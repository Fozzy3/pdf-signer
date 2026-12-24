package co.firmador;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** La misma página del firmador, servida desde el APK, más lo que solo Android puede hacer: "Abrir con", guardar y enviar. */
public class Principal extends Activity {
  private static final String SITIO = "https://appassets.androidplatform.net/"; // dominio reservado para contenido local; nunca sale a la red
  private static final Map<String, String> TIPOS = Map.of("html", "text/html", "js", "text/javascript", "mjs", "text/javascript",
      "css", "text/css", "json", "application/json", "png", "image/png", "wasm", "application/wasm");

  private WebView web;
  private final List<Uri> entradas = new ArrayList<>(); // PDF recibidos; la página los lee en SITIO + "entrada/<n>"
  private int entregadas = 0;
  private ValueCallback<Uri[]> eligiendo;

  @Override protected void onCreate(Bundle estado) {
    super.onCreate(estado);
    web = new WebView(this);
    web.setBackgroundColor(getColor(R.color.fondo));
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setDomStorageEnabled(true);
    web.getSettings().setAllowContentAccess(false);
    web.addJavascriptInterface(new Puente(), "FirmadorApp");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return servir(r.getUrl()); }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith(SITIO); }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> listo, FileChooserParams p) {
        if (eligiendo != null) eligiendo.onReceiveValue(null);
        eligiendo = listo;
        boolean pdf = String.join(",", p.getAcceptTypes()).contains("pdf");
        startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(pdf ? "application/pdf" : "image/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), 1);
        return true;
      }
    });
    View raiz = findViewById(android.R.id.content);
    raiz.setOnApplyWindowInsetsListener((v, i) -> { // barras del sistema y teclado: la página queda siempre entre ellas
      if (android.os.Build.VERSION.SDK_INT >= 30) {
        android.graphics.Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(b.left, b.top, b.right, b.bottom);
        return WindowInsets.CONSUMED;
      }
      return v.onApplyWindowInsets(i);
    });
    setContentView(web);
    if (estado == null) recibir(getIntent()); // si Android cerró la app y la restaura, no firma otra vez el mismo PDF
    web.loadUrl(SITIO + "index.html");
  }

  @Override protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    recibir(i);
    web.evaluateJavascript("window.recibirDeApp?.()", null);
  }

  @Override public void onBackPressed() { // de la vista Firmas al inicio; del inicio, afuera
    if (web.canGoBack()) web.goBack(); else super.onBackPressed();
  }

  private void recibir(Intent i) {
    if ((i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return; // volver desde "recientes" no repite el PDF
    if (Intent.ACTION_VIEW.equals(i.getAction())) agregar(i.getData());
    else if (Intent.ACTION_SEND.equals(i.getAction())) agregar(i.getParcelableExtra(Intent.EXTRA_STREAM));
    else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) {
      List<Uri> varios = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
      if (varios != null) varios.forEach(this::agregar);
    }
  }

  private void agregar(Uri u) {
    if (u != null && "content".equals(u.getScheme())) synchronized (entradas) { entradas.add(u); }
  }

  private String nombre(Uri u) {
    try (Cursor c = getContentResolver().query(u, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
      if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
    } catch (RuntimeException e) { Log.w("Firmador", e); }
    return "documento.pdf";
  }

  private WebResourceResponse servir(Uri u) {
    try {
      if (u.toString().startsWith(SITIO)) {
        String ruta = u.getPath().substring(1);
        if (ruta.startsWith("entrada/")) {
          Uri pdf;
          synchronized (entradas) { pdf = entradas.get(Integer.parseInt(ruta.substring(8))); }
          return new WebResourceResponse("application/pdf", null, getContentResolver().openInputStream(pdf));
        }
        String tipo = TIPOS.getOrDefault(ruta.substring(ruta.lastIndexOf('.') + 1), "application/octet-stream");
        return new WebResourceResponse(tipo, tipo.startsWith("text/") ? "utf-8" : null, getAssets().open(ruta));
      }
    } catch (IOException | RuntimeException e) { Log.w("Firmador", "No pude abrir " + u, e); }
    InputStream vacio = new ByteArrayInputStream(new byte[0]);
    return new WebResourceResponse("text/plain", "utf-8", 404, "No existe", Map.of(), vacio);
  }

  @Override protected void onActivityResult(int pedido, int resultado, Intent datos) {
    super.onActivityResult(pedido, resultado, datos);
    if (eligiendo == null) return;
    Uri[] elegidos = null;
    if (resultado == RESULT_OK && datos != null) {
      ClipData c = datos.getClipData();
      if (c != null) { elegidos = new Uri[c.getItemCount()]; for (int n = 0; n < elegidos.length; n++) elegidos[n] = c.getItemAt(n).getUri(); }
      else if (datos.getData() != null) elegidos = new Uri[] {datos.getData()};
    }
    eligiendo.onReceiveValue(elegidos);
    eligiendo = null;
  }

  /** Lo que la página puede pedirle a Android. */
  private class Puente {
    @JavascriptInterface public String pendientes() throws JSONException {
      JSONArray lista = new JSONArray();
      synchronized (entradas) {
        for (; entregadas < entradas.size(); entregadas++)
          lista.put(new JSONObject().put("ruta", "entrada/" + entregadas).put("nombre", nombre(entradas.get(entregadas))));
      }
      return lista.toString();
    }

    /** Guarda en Descargas y devuelve su dirección, o "" si no pudo. Con `anterior` reemplaza ese mismo archivo. */
    @JavascriptInterface public String guardar(String nombre, String base64, String anterior) {
      Uri u = anterior.isEmpty() ? null : Uri.parse(anterior);
      boolean nuevo = u == null;
      try {
        if (nuevo) {
          ContentValues v = new ContentValues();
          v.put(MediaStore.Downloads.DISPLAY_NAME, nombre);
          v.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
          u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        }
        try (OutputStream s = getContentResolver().openOutputStream(u, "wt")) { s.write(Base64.decode(base64, Base64.DEFAULT)); }
        return u.toString();
      } catch (IOException | RuntimeException e) {
        Log.w("Firmador", "No pude guardar", e);
        if (!nuevo) return guardar(nombre, base64, ""); // la persona borró el anterior
        if (u != null) getContentResolver().delete(u, null, null);
        return "";
      }
    }

    /** WhatsApp, WhatsApp Business o, si no hay ninguno, el menú de compartir. */
    @JavascriptInterface public void enviar(String uri, boolean whatsapp) {
      Uri u = Uri.parse(uri);
      Intent i = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      i.setClipData(ClipData.newRawUri(null, u));
      if (whatsapp) for (String paquete : new String[] {"com.whatsapp", "com.whatsapp.w4b"})
        try { startActivity(new Intent(i).setPackage(paquete)); return; } catch (ActivityNotFoundException e) { /* probar el siguiente */ }
      startActivity(Intent.createChooser(i, null));
    }
  }
}

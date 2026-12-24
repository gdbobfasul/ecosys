// Version: 1.0252
// Запис на получен файл на телефона. Вграденият браузър на приложението не може да „сваля" файлове, създадени в самата
// страница (blob:) — натискането просто не прави нищо. files.js ги подава насам на парчета, а тук отиват в „Download".
package com.pupikes.files;

import android.Manifest;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class PupikesFiles {
  private final BridgeActivity a;
  private OutputStream out; private Uri uri; private File file; private String where;

  private PupikesFiles(BridgeActivity a) { this.a = a; }

  /** Вика се от MainActivity.onCreate. */
  public static void attach(final BridgeActivity a) {
    try {
      a.getBridge().getWebView().addJavascriptInterface(new PupikesFiles(a), "PupikesFiles");
      final ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
      try (InputStream in = a.getAssets().open("pupikes-files.js")) { while ((n = in.read(b)) > 0) o.write(b, 0, n); }
      final String js = o.toString("UTF-8");
      a.getBridge().addWebViewListener(new WebViewListener() {
        @Override public void onPageLoaded(WebView w) { w.evaluateJavascript(js, null); }
      });
    } catch (Throwable e) {}
  }

  static String clean(String name) {
    String s = String.valueOf(name).replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^[.\\s]+", "").trim();
    if (s.length() > 120) s = s.substring(s.length() - 120);
    return s.isEmpty() ? "file" : s;
  }

  @JavascriptInterface public synchronized boolean begin(String name, String mime) {
    abort();
    try {
      name = clean(name);
      if (Build.VERSION.SDK_INT >= 29) {
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        uri = a.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        out = a.getContentResolver().openOutputStream(uri);
        where = "Download/" + name;
      } else {
        // По-стар Android: общата папка иска разрешение; докато го няма — папката на самото приложение.
        boolean ok = Build.VERSION.SDK_INT < 23 || a.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
        if (!ok) a.runOnUiThread(() -> a.requestPermissions(new String[]{ Manifest.permission.WRITE_EXTERNAL_STORAGE }, 4712));
        File d = ok ? Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS) : a.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        d.mkdirs();
        int dot = name.lastIndexOf('.'); String base = dot > 0 ? name.substring(0, dot) : name, ext = dot > 0 ? name.substring(dot) : "";
        file = new File(d, name);
        for (int i = 1; file.exists(); i++) file = new File(d, base + " (" + i + ")" + ext);
        out = new FileOutputStream(file);
        where = ok ? "Download/" + file.getName() : file.getPath();
      }
      return out != null;
    } catch (Throwable e) { abort(); return false; }
  }
  @JavascriptInterface public synchronized boolean chunk(String b64) {
    try { out.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (Throwable e) { abort(); return false; }
  }
  /** Връща къде е файлът; празно = не е записан. */
  @JavascriptInterface public synchronized String end() {
    try {
      out.close(); out = null;
      if (uri != null) {
        ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.IS_PENDING, 0);
        a.getContentResolver().update(uri, v, null, null);
      }
      uri = null; file = null;
      return where;
    } catch (Throwable e) { abort(); return ""; }
  }
  @JavascriptInterface public synchronized void abort() {
    try { if (out != null) out.close(); } catch (Throwable e) {}
    try { if (uri != null) a.getContentResolver().delete(uri, null, null); if (file != null) file.delete(); } catch (Throwable e) {}
    out = null; uri = null; file = null;
  }
}

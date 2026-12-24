// Version: 1.0252
// Общата настройка „кога се обновяват програмите": другите програми Pupikes я четат оттук (PupikesUpdater.managedMode).
// Само четене на една дума — нищо лично.
package com.pupikes.manager;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;

public class ModeProvider extends ContentProvider {
  @Override public boolean onCreate() { return true; }
  @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
    MatrixCursor c = new MatrixCursor(new String[]{ "mode" });
    c.addRow(new Object[]{ com.pupikes.update.PupikesUpdater.mode(getContext()) });
    return c;
  }
  @Override public String getType(Uri u) { return "vnd.android.cursor.item/vnd.pupikes.updates"; }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String s, String[] a) { return 0; }
  @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}

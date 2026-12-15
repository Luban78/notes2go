package cz.luban.notes2go;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.Manifest;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.HashSet;

/**
 * 692O: E2E-safe remote alarm projection. Saved locally: note ID, alarm times,
 * revisions, and Android numeric IDs only. No note text, secrets or access tokens.
 * An FCM message is dispatched by Google's FCM service after LubaServer verifies
 * the sender's auth and recipient ownership. A background WebView is NOT started.
 */
final class LubaNoteRemoteAlarm692O {
  private static final String PREF = "lubanote_remote_alarm_692O";
  private static final String RECORDS = "records";
  private static final String OWNER = "owner";
  // 692V: Only technical IDs/timestamps from the APK LocalNotifications scheduler.
  private static final String LOCAL_PREF_692V = "lubanote_local_alarm_692V";
  private static final String LOCAL_RECORDS_692V = "alarms";
  private static final String CHANNEL = "reminders";
  private static final long MAX_FUTURE = 366L * 24 * 60 * 60 * 1000;

  // 699AC: Keep only the last confirmed Android alarm-limit failure.
  // Background receivers cannot show UI; the WebView reads this timestamp later.
  private static final String LIMIT_PREF_699AC = "lubanote_alarm_limit_699AC";
  private static final String LIMIT_AT_699AC = "lastLimitFailureMs";

  static long lastAlarmLimitFailure699AC(Context ctx) {
    return ctx.getSharedPreferences(LIMIT_PREF_699AC, Context.MODE_PRIVATE)
      .getLong(LIMIT_AT_699AC, 0L);
  }

  private static boolean isAlarmLimitFailure699AC(RuntimeException ex) {
    if (!(ex instanceof IllegalStateException)) return false;
    String message = String.valueOf(ex.getMessage()).toLowerCase(java.util.Locale.ROOT);
    return message.contains("maximum limit of concurrent alarms") ||
      (message.contains("alarm") &&
        (message.contains("limit") || message.contains("too many")));
  }

  private static void rememberAlarmLimitFailure699AC(Context ctx) {
    ctx.getSharedPreferences(LIMIT_PREF_699AC, Context.MODE_PRIVATE)
      .edit().putLong(LIMIT_AT_699AC, System.currentTimeMillis()).commit();
  }

  private LubaNoteRemoteAlarm692O() {}

  // 692X: read-only delivery forensics, no note text or E2E data. This journal
  // survives process death and is not transmitted anywhere. Limited to 90 rows.
  private static final String DIAG_PREF_692X = "lubanote_alarm_diag_692X";
  private static final String DIAG_ROWS_692X = "rows";
  static synchronized void diag692X(Context ctx, String kind, String id, long at, String detail) {
    try {
      String fingerprint = id == null ? "-" : Integer.toHexString(id.hashCode());
      String entry = System.currentTimeMillis() + " | " + kind +
        " | noteHash=" + fingerprint + " | targetMs=" + at +
        " | lagSec=" + (at > 0 ? (System.currentTimeMillis()-at)/1000L : -1L) +
        " | " + detail;
      SharedPreferences pref=ctx.getSharedPreferences(DIAG_PREF_692X,Context.MODE_PRIVATE);
      JSONArray previous=new JSONArray(pref.getString(DIAG_ROWS_692X,"[]"));
      JSONArray next=new JSONArray();
      for(int i=Math.max(0,previous.length()-89);i<previous.length();i++) next.put(previous.opt(i));
      next.put(entry);
      pref.edit().putString(DIAG_ROWS_692X,next.toString()).commit();
    } catch (Exception ignored) { /* Diagnostics must NEVER interrupt reminders. */ }
  }
  /* 696Z: Separate, bounded, near-term forensic trace.
   * Diagnostic only: NEVER changes an alarm, its PendingIntent or user data.
   * The existing 692X journal stays untouched; far-future recurring alarms
   * cannot push the relevant ARM/CANCEL/FIRE evidence out of this trace.
   * Only technical timestamps, methods, opaque note fingerprints and power
   * states are stored; never note titles, bodies, secrets or account IDs.
   */
  private static final String DIAG_TRACE_696Z = "trace_696Z";
  private static final long TRACE_FUTURE_696Z = 36L * 60L * 60L * 1000L;
  private static final long TRACE_PAST_696Z = 3L * 60L * 60L * 1000L;
  private static void diag696Z(Context ctx, String kind, String id, long at, String detail) {
    try {
      final long now=System.currentTimeMillis();
      if (at>0 && (at<now-TRACE_PAST_696Z || at>now+TRACE_FUTURE_696Z)) return;
      StringBuilder state=new StringBuilder();
      android.os.PowerManager power=(android.os.PowerManager)ctx.getSystemService(Context.POWER_SERVICE);
      if(power!=null) {
        state.append(" interactive=").append(power.isInteractive());
        if(Build.VERSION.SDK_INT>=23) {
          state.append(" idle=").append(power.isDeviceIdleMode());
          state.append(" exempt=").append(power.isIgnoringBatteryOptimizations(ctx.getPackageName()));
        }
        state.append(" saver=").append(power.isPowerSaveMode());
      }
      AlarmManager alarms=(AlarmManager)ctx.getSystemService(Context.ALARM_SERVICE);
      state.append(" exactAllowed=").append(alarms!=null &&
          (Build.VERSION.SDK_INT<31 || alarms.canScheduleExactAlarms()));
      String fingerprint=id==null?"-":Integer.toHexString(id.hashCode());
      String entry=now+" | "+kind+" | noteHash="+fingerprint+
          " | targetMs="+at+" | delayMs="+(at>0?now-at:-1L)+
          " | elapsedMs="+android.os.SystemClock.elapsedRealtime()+
          " | "+detail+state;
      SharedPreferences pref=ctx.getSharedPreferences(DIAG_PREF_692X,Context.MODE_PRIVATE);
      JSONArray previous=new JSONArray(pref.getString(DIAG_TRACE_696Z,"[]"));
      JSONArray next=new JSONArray();
      for(int i=Math.max(0,previous.length()-999);i<previous.length();i++) next.put(previous.opt(i));
      next.put(entry);
      pref.edit().putString(DIAG_TRACE_696Z,next.toString()).commit();
    } catch(Exception ignored) { /* Tracing must NEVER block alarms. */ }
  }

  static synchronized String diagnosticReport692X(Context ctx) {
    StringBuilder report=new StringBuilder();
    report.append("LUBANOTE ALARM FORENSICS / 692X\n");
    report.append("READ-ONLY | no note titles, bodies, E2E or tokens\n");
    report.append("CapturedMs=").append(System.currentTimeMillis()).append("\n");
    report.append("AndroidAPI=").append(Build.VERSION.SDK_INT);
    AlarmManager alarms=(AlarmManager)ctx.getSystemService(Context.ALARM_SERVICE);
    report.append(" exactAllowed=").append(alarms!=null && (Build.VERSION.SDK_INT<31 || alarms.canScheduleExactAlarms()));
    try {
      android.os.PowerManager power=(android.os.PowerManager)ctx.getSystemService(Context.POWER_SERVICE);
      if(power!=null) {
        report.append(" batteryExempt=").append(Build.VERSION.SDK_INT<23 || power.isIgnoringBatteryOptimizations(ctx.getPackageName()));
        report.append(" powerSave=").append(power.isPowerSaveMode());
        if(Build.VERSION.SDK_INT>=23) report.append(" idleNow=").append(power.isDeviceIdleMode());
      }
    } catch (Exception ignored) {}
    report.append("\nACTIVE APP NOTIFICATIONS (technical IDs only):\n");
    HashSet<Integer> remote=new HashSet<>();
    JSONObject records=load(ctx);
    JSONArray keys=records.names();
    if(keys!=null) for(int i=0;i<keys.length();i++) {
      String id=keys.optString(i,"");
      JSONObject row=records.optJSONObject(id);
      if(row==null) continue;
      for(String k:new String[]{"delivered","times"}) {
        JSONArray times=row.optJSONArray(k);
        if(times!=null) for(int j=0;j<times.length();j++) remote.add(requestId(id,times.optLong(j,0)));
      }
    }
    JSONObject local=localIndex692V(ctx);
    try {
      NotificationManager manager=(NotificationManager)ctx.getSystemService(Context.NOTIFICATION_SERVICE);
      if(manager!=null && Build.VERSION.SDK_INT>=23) {
        android.service.notification.StatusBarNotification[] active=manager.getActiveNotifications();
        int count=0;
        for(android.service.notification.StatusBarNotification item:active) {
          Notification n=item.getNotification();
          String channel=Build.VERSION.SDK_INT>=26?n.getChannelId():"legacy";
          if(!CHANNEL.equals(channel)) continue;
          int nId=item.getId();
          String route=remote.contains(nId)?"FCM_692O":
            local.has(Integer.toString(nId))?"APK_LOCAL_INDEXED":"LOCAL_OR_OTHER";
          report.append("id=").append(nId).append(" route=").append(route)
              .append(" postedMs=").append(item.getPostTime())
              .append(" shownWhenMs=").append(n.when)
              .append(" channel=").append(channel).append("\n");
          count++;
        }
        report.append("activeReminders=").append(count).append("\n");
      }
    } catch(Exception error) {report.append("activeReadUnavailable\n");}
    report.append(LubaNoteNotificationQueue699DCW.diagnosticReport(ctx));
    report.append("EVENT LOG (oldest to newest):\n");
    try {
      JSONArray rows=new JSONArray(ctx.getSharedPreferences(DIAG_PREF_692X,Context.MODE_PRIVATE).getString(DIAG_ROWS_692X,"[]"));
      for(int i=0;i<rows.length();i++) report.append(rows.optString(i,"")).append("\n");
    } catch(Exception ignored) {report.append("journalUnavailable\n");}
    report.append("696Z NEAR-TERM TRACE (past 3h / next 36h at event time; max 120 rows):\n");
    report.append("ARM/CANCEL = FCM/shared-native; LOCAL_INDEX = metadata, not Capacitor receiver proof.\n");
    try {
      JSONArray rows=new JSONArray(ctx.getSharedPreferences(DIAG_PREF_692X,Context.MODE_PRIVATE)
          .getString(DIAG_TRACE_696Z,"[]"));
      for(int i=0;i<rows.length();i++) report.append(rows.optString(i,"")).append("\n");
    } catch(Exception ignored) {report.append("696ZTraceUnavailable\n");}
    return report.toString();
  }

  // 699D-CW: map an already delivered native ID during upgrade. Read only.
  static JSONObject legacyDelivered699DCW(Context ctx,int notificationId) {
    try {
      JSONObject records=load(ctx);
      java.util.Iterator<String> keys=records.keys();
      while(keys.hasNext()) {
        String note=keys.next();
        JSONObject row=records.optJSONObject(note);
        JSONArray delivered=row==null?null:row.optJSONArray("delivered");
        if(delivered==null) continue;
        for(int i=0;i<delivered.length();i++) {
          long at=delivered.optLong(i,0L);
          if(at>0 && requestId(note,at)==notificationId)
            return deliveryRow699DCW3(row,note,at);
        }
      }
    } catch(Exception ignored) {}
    return null;
  }

  // Legacy deliveries have no per-occurrence recurrence bit. Match the exact
  // calendar occurrence, not merely a note ID or its current recurring flag.
  private static JSONObject deliveryRow699DCW3(JSONObject row,String note,long at) throws Exception {
    JSONObject out=new JSONObject().put("id",requestId(note,at)).put("at",at)
      .put("route","remote").put("noteId",note);
    JSONObject rule=row.optJSONObject("recurringRule699W");
    long base=row.optLong("recurringBaseAt699W",0L);
    if(base>0 && at>1 && LubaNoteRecurrence699W.valid(rule) &&
        LubaNoteRecurrence699W.next(base,rule,at-1)==at)
      out.put("recurring",true);
    return out;
  }

  // Recover only previously delivered, still registered occurrences. Never use
  // future times or re-arm an alarm. The sticky flag is the cancellation fence.
  static synchronized java.util.List<JSONObject> recoverDelivered699DCW(Context ctx) {
    java.util.List<JSONObject> out=new java.util.ArrayList<>();
    try {
      JSONObject records=load(ctx);
      java.util.Iterator<String> keys=records.keys();
      while(keys.hasNext()) {
        String note=keys.next();
        JSONObject row=records.optJSONObject(note);
        JSONArray delivered=row==null?null:row.optJSONArray("delivered");
        if(delivered==null) continue;
        for(int i=0;i<delivered.length();i++) {
          long at=delivered.optLong(i,0L);
          int notificationId=requestId(note,at);
          if(at<=0 || at>System.currentTimeMillis() || notificationId<=0 ||
              !LubaNoteStickyPlugin.jeAktivni(ctx,notificationId)) continue;
          out.add(deliveryRow699DCW3(row,note,at));
        }
      }
      out.sort(java.util.Comparator.comparingLong(row->row.optLong("at")));
    } catch(Exception ignored) {}
    return out;
  }

  static synchronized String deliveredTitle699DCW(Context ctx,String noteId) {
    JSONObject row=load(ctx).optJSONObject(noteId);
    return row==null?"":row.optString("title","");
  }

  private static int requestId(String noteId, long at) {
    return (noteId + "|" + at + "|692O").hashCode() & 0x7fffffff;
  }

  private static PendingIntent intent(Context ctx, String noteId, long at, int flags) {
    Intent i = new Intent(ctx, LubaNoteRemoteAlarmReceiver692O.class);
    i.setAction("cz.luban.notes2go.REMOTE_ALARM_692O");
    i.putExtra("noteId", noteId);
    i.putExtra("at", at);
    return PendingIntent.getBroadcast(ctx, requestId(noteId, at), i, flags | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
  }

  private static void cancel(Context ctx, String id, long at) {
    cancel(ctx,id,at,"unspecified");
  }
  private static void cancel(Context ctx, String id, long at, String reason) {
    AlarmManager manager = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
    PendingIntent pi = intent(ctx,id,at,PendingIntent.FLAG_NO_CREATE);
    diag696Z(ctx,"CANCEL",id,at,"reason="+reason+" piExists="+(pi!=null));
    if (pi != null) {
      if (manager != null) manager.cancel(pi);
      pi.cancel();
    }
    // Remove sticky registration before cancel; the delete receiver must not
    // silently recreate an alarm which the user already resolved.
    ctx.getSharedPreferences("lubanote_sticky_notifications_683au", Context.MODE_PRIVATE)
        .edit().remove("n_" + requestId(id,at)).commit();
    NotificationManager notifications = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
    if (notifications != null) notifications.cancel(requestId(id,at));
    LubaNoteNotificationQueue699DCW.remove(ctx,requestId(id,at),false);
  }

  // 699W: all callers see an ordinary failure, NEVER a process-killing
  // IllegalStateException from AlarmManager's per-UID 500-alarm limit.
  private static boolean schedule(Context ctx, String id, long at) {
    if (at <= System.currentTimeMillis() + (googleIdGC10B(id)?0L:500L) || at > System.currentTimeMillis() + MAX_FUTURE) {
      diag692X(ctx,"REMOTE_ARM_SKIPPED",id,at,"outside_future_window");
      return false;
    }
    try {
      AlarmManager manager=(AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
      if (manager==null) return false;
      PendingIntent pi=intent(ctx,id,at,PendingIntent.FLAG_UPDATE_CURRENT);
      String method="";
      if(Build.VERSION.SDK_INT>=23) {
        if(Build.VERSION.SDK_INT>=31 && !manager.canScheduleExactAlarms()) {
          manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pi);
          method="INEXACT_IDLE_PERMISSION";
        } else {
          try {manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pi); method="EXACT_ALLOW_IDLE";}
          catch(SecurityException ex) {manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pi);method="INEXACT_SECURITY_FALLBACK";}
        }
      } else if(Build.VERSION.SDK_INT>=19) {
        manager.setExact(AlarmManager.RTC_WAKEUP,at,pi);method="EXACT_PRE23";
      } else {manager.set(AlarmManager.RTC_WAKEUP,at,pi);method="LEGACY";}
      diag692X(ctx,"REMOTE_ARM",id,at,method);
      diag696Z(ctx,"ARM",id,at,"method="+method);
      return true;
    } catch(RuntimeException ex) {
      // 699AC: Do not classify every IllegalStateException as the 500-alarm limit.
      if (isAlarmLimitFailure699AC(ex)) {
        rememberAlarmLimitFailure699AC(ctx);
        diag692X(ctx,"REMOTE_ARM_LIMIT_699AC",id,at,"android_alarm_limit");
      }
      diag692X(ctx,"REMOTE_ARM_BLOCKED_699W",id,at,
        ex instanceof IllegalStateException ? "android_alarm_limit_or_state" : "native_schedule_exception");
      return false;
    }
  }

  // One physical AlarmManager slot per note, even when FCM gives multiple
  // Planner timestamps. The rest are saved as metadata, NOT Android alarms.
  private static long earliest(JSONObject row,long now) {
    JSONArray arr=row==null?null:row.optJSONArray("times");
    long min=Long.MAX_VALUE;
    if(arr!=null) for(int i=0;i<arr.length();i++) {
      long at=arr.optLong(i,0L);
      if(at>now+500 && at<min) min=at;
    }
    return min==Long.MAX_VALUE?0L:min;
  }
  private static boolean armHead(Context ctx,String id,JSONObject row) {
    long at=earliest(row,System.currentTimeMillis());
    return at==0L || schedule(ctx,id,at);
  }

  // 699W – locally owned recurring note. The rule is saved in private native
  // preferences, not in AlarmManager. Each delivery arms exactly one successor.
  static synchronized boolean scheduleLocalRecurring699W(Context ctx,String id,int localId,
      long at,long baseAt,JSONObject rule,String title,String preview,String proof) {
    if(!validNote692V(id) || !validLocalId692V(localId) ||
       !LubaNoteRecurrence699W.valid(rule) || baseAt<=0 ||
       at<=System.currentTimeMillis()+500L || at>System.currentTimeMillis()+MAX_FUTURE ||
       LubaNoteRecurrence699W.next(baseAt,rule,System.currentTimeMillis()-1000L)!=at) return false;
    try {
      JSONObject records=load(ctx);
      JSONObject row=records.optJSONObject(id);
      if(row==null) row=new JSONObject();
      // Migration: delete the 32/48 OLD remote slots for THIS note only.
      JSONArray old=row.optJSONArray("times");
      if(old!=null) for(int i=0;i<old.length();i++) {
        long oldAt=old.optLong(i,0);
        if(oldAt>System.currentTimeMillis() && oldAt!=at)
          cancel(ctx,id,oldAt,"699W_RECURRING_MIGRATION");
      }
      JSONArray times=new JSONArray(); times.put(at);
      row.put("times",times);
      row.put("localAt692Z",at);
      row.put("localId692Z",localId);
      row.put("recurringNextAt699W",at);
      row.put("recurringBaseAt699W",baseAt);
      row.put("recurringRule699W",new JSONObject(rule.toString()));
      row.put("recurringProof699W",proof==null?"":proof);
      row.put("title",title==null||title.isEmpty()?"LubaNote":title);
      row.put("preview",preview==null||preview.isEmpty()?"Máš naplánovanou připomínku.":preview);
      records.put(id,row);
      save(ctx,records);
      boolean armed=armHead(ctx,id,row);
      diag692X(ctx,"RECURRING_699W_LOCAL",id,at,armed?"single_slot_armed":"native_schedule_blocked");
      return armed;
    } catch(Exception e) {
      diag692X(ctx,"RECURRING_699W_ERROR",id,at,"native_recurrence_error");
      return false;
    }
  }

  /* 692V: APK-local alarm index. The browser's numeric notification IDs are
     NOT transferable across devices. Pair by (parent note, exact timestamp)
     instead. No note titles/bodies, E2E content or login secrets are stored. */
  private static JSONObject localIndex692V(Context ctx) {
    try {
      return new JSONObject(ctx.getSharedPreferences(LOCAL_PREF_692V,Context.MODE_PRIVATE)
          .getString(LOCAL_RECORDS_692V,"{}"));
    } catch(Exception ignored) { return new JSONObject(); }
  }
  private static void saveLocalIndex692V(Context ctx,JSONObject data) {
    ctx.getSharedPreferences(LOCAL_PREF_692V,Context.MODE_PRIVATE).edit()
        .putString(LOCAL_RECORDS_692V,data.toString()).commit();
  }
  private static boolean validNote692V(String noteId) {
    return noteId!=null && noteId.matches("[a-zA-Z0-9_:-]{1,128}");
  }
  private static boolean validLocalId692V(int localId) {
    return localId > 0;
  }
  private static JSONObject record692V(String noteId,int localId,long at) throws org.json.JSONException {
    JSONObject record=new JSONObject();
    record.put("noteId",noteId);
    record.put("id",localId);
    record.put("at",at);
    return record;
  }
  private static boolean capacitorPendingExists692V(Context ctx,int localId) {
    try {
      Class<?> cls=Class.forName("com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher");
      int flags=PendingIntent.FLAG_NO_CREATE;
      if(Build.VERSION.SDK_INT>=31) flags|=PendingIntent.FLAG_MUTABLE;
      PendingIntent pi=PendingIntent.getBroadcast(ctx,localId,new Intent(ctx,cls),flags);
      return pi!=null;
    } catch(Exception ignored) {return false;}
  }
  private static boolean hasLocalAt692V(Context ctx,JSONObject local,String noteId,long at) {
    JSONArray keys=local.names();
    if(keys==null) return false;
    for(int i=0;i<keys.length();i++) {
      JSONObject row=local.optJSONObject(keys.optString(i,""));
      if(row==null || !noteId.equals(row.optString("noteId","")) || row.optLong("at",-1L)!=at) continue;
      int localId=row.optInt("id",0);
      if(validLocalId692V(localId) && capacitorPendingExists692V(ctx,localId)) return true;
    }
    return false;
  }
  static synchronized void trackLocal692V(Context ctx,String noteId,int localId,long at) {
    if(!validNote692V(noteId) || !validLocalId692V(localId) ||
       at<=System.currentTimeMillis() || at>System.currentTimeMillis()+MAX_FUTURE) return;
    JSONObject local=localIndex692V(ctx);
    try {
      local.put(Integer.toString(localId),record692V(noteId,localId,at));
      saveLocalIndex692V(ctx,local);
      diag692X(ctx,"LOCAL_ARM_TRACKED",noteId,at,"localId="+localId);
      diag696Z(ctx,"LOCAL_INDEX_ARM",noteId,at,"localId="+localId+" index_only=true");
      // 692W: never cancel the exact remote alarm merely because a local one exists.
    } catch(Exception ignored) {}
  }
  static synchronized void forgetLocal692V(Context ctx,int localId) {
    if(!validLocalId692V(localId)) return;
    JSONObject local=localIndex692V(ctx);
    JSONObject previous696Z=local.optJSONObject(Integer.toString(localId));
    if(previous696Z!=null) diag696Z(ctx,"LOCAL_INDEX_FORGET",
      previous696Z.optString("noteId",""),previous696Z.optLong("at",0L),
      "localId="+localId+" index_only=true");
    local.remove(Integer.toString(localId));
    saveLocalIndex692V(ctx,local);
  }
  static synchronized boolean replaceLocalSnapshot692V(Context ctx,JSONArray items) {
    if(items==null || items.length()>4096) return false;
    JSONObject local=new JSONObject();
    try {
      for(int i=0;i<items.length();i++) {
        JSONObject row=items.optJSONObject(i);
        if(row==null) return false;
        String noteId=row.optString("noteId","");
        int localId=row.optInt("id",0);
        long at=Long.parseLong(row.optString("at","0"));
        if(!validNote692V(noteId) || !validLocalId692V(localId) ||
           at<=0 || at>System.currentTimeMillis()+MAX_FUTURE) return false;
        local.put(Integer.toString(localId),record692V(noteId,localId,at));
      }
      saveLocalIndex692V(ctx,local);
      // 692W: never cancel the exact remote alarm merely because a local one exists.
      return true;
    } catch(Exception ignored) {return false;}
  }
  // A web update may change/disable an alarm. Revoke only local alarms that
  // belong to THIS note and whose old timestamp is no longer requested.
  private static void cancelObsoleteLocal692V(Context ctx,String noteId,HashSet<Long> requested) {
    JSONObject local=localIndex692V(ctx);
    JSONArray keys=local.names();
    if(keys==null) return;
    boolean changed=false;
    for(int i=0;i<keys.length();i++) {
      String key=keys.optString(i,"");
      JSONObject row=local.optJSONObject(key);
      if(row==null || !noteId.equals(row.optString("noteId",""))) continue;
      long at=row.optLong("at",0);
      if(requested.contains(at)) continue;
      int localId=row.optInt("id",0);
      if(validLocalId692V(localId)) {
        diag696Z(ctx,"CAPACITOR_CANCEL",noteId,at,"reason=FCM_LOCAL_OBSOLETE localId="+localId);
        cancelCapacitor(ctx,localId);
      }
      local.remove(key);
      changed=true;
    }
    if(changed) saveLocalIndex692V(ctx,local);
  }

  /* Cancel an alarm scheduled earlier by Capacitor LocalNotifications 6.x.
     Only the explicitly supplied numeric IDs are touched; no unrelated alarms. */
  private static void cancelCapacitor(Context ctx, int id) {
    if (id <= 0) return;
    try {
      Class<?> cls = Class.forName("com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher");
      Intent intent = new Intent(ctx, cls);
      int flags = PendingIntent.FLAG_NO_CREATE;
      if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
      PendingIntent pi = PendingIntent.getBroadcast(ctx,id,intent,flags);
      diag692X(ctx,"LOCAL_CANCEL_ATTEMPT",null,0,"localId="+id+" foundPI="+(pi!=null));
      if (pi != null) {
        AlarmManager manager = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (manager != null) manager.cancel(pi);
        pi.cancel();
      }
      ctx.getSharedPreferences("lubanote_sticky_notifications_683au", Context.MODE_PRIVATE)
          .edit().remove("n_" + id).commit();
      NotificationManager manager = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
      if (manager != null) manager.cancel(id);
      LubaNoteNotificationQueue699DCW.remove(ctx,id,true);
    } catch (RuntimeException | ClassNotFoundException ignored) {
      diag692X(ctx,"LOCAL_CANCEL_ERROR",null,0,"localId="+id);
      // Optional Capacitor plugin unavailable; JS restore remains the fallback.
    }
  }

  private static JSONObject load(Context ctx) {
    try {return new JSONObject(ctx.getSharedPreferences(PREF,Context.MODE_PRIVATE).getString(RECORDS,"{}"));}
    catch (Exception e) {return new JSONObject();}
  }
  private static void save(Context ctx, JSONObject data) {
    ctx.getSharedPreferences(PREF,Context.MODE_PRIVATE).edit().putString(RECORDS,data.toString()).commit();
  }
  private static void clearRecords(Context ctx, JSONObject data) {
    JSONArray keys = data.names();
    if (keys == null) return;
    for (int i=0;i<keys.length();i++) {
      String id=keys.optString(i,"");
      JSONObject row=data.optJSONObject(id);
      JSONArray times=row == null ? null : row.optJSONArray("times");
      if (times != null) for (int j=0;j<times.length();j++) cancel(ctx,id,times.optLong(j,0),"CLEAR_RECORDS");
      JSONArray delivered=row == null ? null : row.optJSONArray("delivered");
      if (delivered != null) for (int j=0;j<delivered.length();j++) cancel(ctx,id,delivered.optLong(j,0),"CLEAR_RECORDS_DELIVERED");
    }
  }
  /* 692Z-A: Local ordinary note reminders use THE SAME Android PendingIntent
   * and notification ID as the exact FCM 692O route. This is deliberately
   * restricted to one non-recurring note occurrence; Planner and recurring
   * alarms stay on their proven scheduler until their distinct identities
   * can be migrated safely. FCM and APK no longer create two alarms for
   * this ordinary-note case. */
  static synchronized boolean scheduleLocalNote692Z(Context ctx,String id,int localId,
      long at,String title,String preview) {
    if(!validNote692V(id) || !validLocalId692V(localId) ||
        at<=System.currentTimeMillis()+500L || at>System.currentTimeMillis()+MAX_FUTURE) return false;
    try {
      JSONObject records=load(ctx);
      JSONObject row=records.optJSONObject(id);
      if(row==null) row=new JSONObject();
      long oldAt=row.optLong("localAt692Z",0L);
      JSONArray times=row.optJSONArray("times");
      if(times==null) times=new JSONArray();
      // Migrate an old note occurrence without changing other FCM/Planner times.
      JSONArray future=new JSONArray();
      boolean already=false;
      for(int i=0;i<times.length();i++) {
        long current=times.optLong(i,0L);
        if(current==at) {already=true;future.put(current);}
        else if(current==oldAt && oldAt>0) cancel(ctx,id,current,"LOCAL_TIME_REPLACED");
        else if(current>System.currentTimeMillis()) future.put(current);
      }
      if(!already) future.put(at);
      row.put("times",future);
      row.put("localAt692Z",at);
      row.put("localId692Z",localId);
      row.put("title",title==null || title.isEmpty()?"LubaNote":title);
      row.put("preview",preview==null || preview.isEmpty()?"Máš naplánovanou připomínku.":preview);
      // Persist BEFORE arming. Never clear the previous row on failure.
      records.put(id,row);
      save(ctx,records);
      // 699W: creating a PendingIntent is NOT proof AlarmManager accepted it.
      boolean armed=schedule(ctx,id,at);
      diag692X(ctx,"UNIFIED_LOCAL_ARM_692Z",id,at,"localId="+localId+" armed="+armed);
      diag696Z(ctx,"LOCAL_SHARED_SLOT",id,at,"localId="+localId+" armed="+armed);
      return armed;
    } catch(Exception e) {
      diag692X(ctx,"UNIFIED_LOCAL_ERROR_692Z",id,at,"native_schedule_failed");
      return false;
    }
  }

  // Cancel one locally owned note ID. Do not touch unrelated Planner times.
  static synchronized boolean cancelLocalNote692Z(Context ctx,int localId) {
    if(!validLocalId692V(localId)) return false;
    try {
      JSONObject records=load(ctx);
      JSONArray names=records.names();
      if(names==null) return false;
      boolean changed=false;
      for(int i=0;i<names.length();i++) {
        String id=names.optString(i,"");
        JSONObject row=records.optJSONObject(id);
        if(row==null || row.optInt("localId692Z",0)!=localId) continue;
        long at=row.optLong("localAt692Z",0L);
        JSONArray times=row.optJSONArray("times");
        JSONArray future=new JSONArray();
        if(times!=null) for(int j=0;j<times.length();j++) {
          long value=times.optLong(j,0);
          if(value==at) cancel(ctx,id,at,"LOCAL_NOTE_CANCELLED");
          else if(value>System.currentTimeMillis()) future.put(value);
        }
        JSONArray delivered=row.optJSONArray("delivered");
        JSONArray keptDelivered=new JSONArray();
        if(delivered!=null) for(int j=0;j<delivered.length();j++) {
          long value=delivered.optLong(j,0);
          if(value==at) cancel(ctx,id,at,"LOCAL_NOTE_CANCELLED");
          else keptDelivered.put(value);
        }
        row.put("times",future);
        row.put("delivered",keptDelivered);
        row.remove("localAt692Z");
        row.remove("localId692Z");
        row.remove("recurringNextAt699W");
        row.remove("recurringBaseAt699W");
        row.remove("recurringRule699W");
        row.remove("recurringProof699W");
        records.put(id,row);
        changed=true;
        diag692X(ctx,"UNIFIED_LOCAL_CANCEL_692Z",id,at,"localId="+localId);
      }
      if(changed) save(ctx,records);
      return changed;
    } catch(Exception ignored) {return false;}
  }

  // For 691AZ/691AX preflight provide exact same pending shape as Capacitor.
  static synchronized JSONArray localNotePending692Z(Context ctx) {
    JSONArray result=new JSONArray();
    try {
      JSONObject records=load(ctx);
      JSONArray names=records.names();
      if(names==null) return result;
      for(int i=0;i<names.length();i++) {
        String id=names.optString(i,"");
        JSONObject row=records.optJSONObject(id);
        if(row==null) continue;
        long at=row.optLong("localAt692Z",0);
        int localId=row.optInt("localId692Z",0);
        JSONArray times=row.optJSONArray("times");
        if(at<=System.currentTimeMillis() || !validLocalId692V(localId) || times==null) continue;
        boolean found=false;
        for(int j=0;j<times.length();j++) if(times.optLong(j,0)==at) found=true;
        if(!found || intent(ctx,id,at,PendingIntent.FLAG_NO_CREATE)==null) continue;
        JSONObject item=new JSONObject();
        item.put("id",localId);
        item.put("title",row.optString("title","LubaNote"));
        item.put("body",row.optString("preview","Máš naplánovanou připomínku."));
        JSONObject extra=new JSONObject();
        extra.put("lubanoteType","note");
        extra.put("taskId",id);
        if(row.optJSONObject("recurringRule699W")!=null && row.optLong("recurringNextAt699W",0)==at) {
          extra.put("recurring",true);
          extra.put("lubanoteRecurringProof691AX",row.optString("recurringProof699W",""));
        }
        item.put("extra",extra);
        JSONObject schedule=new JSONObject();
        schedule.put("at",at);
        schedule.put("allowWhileIdle",true);
        item.put("schedule",schedule);
        result.put(item);
      }
    } catch(Exception ignored) {}
    return result;
  }

  static synchronized void clearAll(Context ctx) {
    clearRecords(ctx,load(ctx));
    ctx.getSharedPreferences(PREF,Context.MODE_PRIVATE).edit().remove(RECORDS).apply();
  }

  // Foreground sync rebuilds future alarms using the existing LubaNote local
  // scheduler. Keep already delivered notifications visible until the user acts.
  static synchronized void clearScheduledAfterSync(Context ctx) {
    JSONObject records = load(ctx);
    JSONArray keys = records.names();
    if (keys == null) return;
    int keptCount696Z=0, cancelledCount696Z=0;
    for (int i=0; i<keys.length(); i++) {
      String id = keys.optString(i, "");
      JSONObject row = records.optJSONObject(id);
      if (row == null) continue;
      if(googleIdGC10B(id))continue; // GC10B: no native-note handoff for Google
      JSONArray times = row.optJSONArray("times");
      JSONArray kept=new JSONArray();
      long localAt=row.optLong("localAt692Z",0L);
      if (times != null) for (int j=0; j<times.length(); j++) {
        long at=times.optLong(j,0L);
        if(at==localAt && at>System.currentTimeMillis() &&
            intent(ctx,id,at,PendingIntent.FLAG_NO_CREATE)!=null) {
          kept.put(at);
          keptCount696Z++;
          diag696Z(ctx,"HANDOFF_KEEP",id,at,"reason=LOCAL_SHARED_SLOT");
        } else {
          cancel(ctx,id,at,"SYNC_HANDOFF");
          cancelledCount696Z++;
        }
      }
      try {
        row.put("times",kept);
        if(row.optLong("localAt692Z",0L)<=0L) {
          row.remove("recurringRule699W");
          row.remove("recurringNextAt699W");
          row.remove("recurringBaseAt699W");
          row.remove("recurringProof699W");
        }
        records.put(id,row);
      } catch(Exception ignored) {}
    }
    save(ctx, records);
    diag692X(ctx,"FOREGROUND_SYNC_HANDOFF",null,0,"remote_future_alarms_cleared");
    diag696Z(ctx,"HANDOFF_SUMMARY",null,0,
      "kept="+keptCount696Z+" cancelled="+cancelledCount696Z);
  }

  // Remove only the delivered instance the user acted on (Planner and note
  // alarms can coexist under one parent note). Must run AFTER a successful save.
  // 699AB: MainActivity is exported for Android launcher intents. Only accept
  // direct notification taps for an occurrence that the native receiver
  // actually delivered. Prevent arbitrary external intents opening a note.
  static synchronized boolean isDeliveredTap699AB(Context ctx,String id,long at) {
    JSONObject row=load(ctx).optJSONObject(id);
    JSONArray delivered=row==null?null:row.optJSONArray("delivered");
    if(delivered==null) return false;
    for(int i=0;i<delivered.length();i++) {
      if(delivered.optLong(i,0L)==at) return true;
    }
    return false;
  }

  static synchronized void resolveDelivered(Context ctx,String id,long at) {
    JSONObject records=load(ctx);
    JSONObject row=records.optJSONObject(id);
    if (row == null) return;
    JSONArray delivered=row.optJSONArray("delivered");
    if (delivered==null) return;
    JSONArray remaining=new JSONArray();
    boolean changed=false;
    for(int i=0;i<delivered.length();i++) {
      long t=delivered.optLong(i,0);
      if (t == at || Math.abs(t-at)<=60000L) {
        cancel(ctx,id,t,"USER_RESOLVED");
        changed=true;
      } else remaining.put(t);
    }
    if (!changed) return;
    try { row.put("delivered",remaining); records.put(id,row); save(ctx,records); }
    catch(Exception ignored) {}
  }

  // 699D-AQ: Exact delivery cleanup only. Never cancel an AlarmManager slot,
  // change the recurrence, or clear another timestamp within a minute.
  static synchronized boolean resolveRemoteOccurrence699DAQ(Context ctx,String id,long at) {
    try {
      JSONObject records=load(ctx);
      JSONObject row=records.optJSONObject(id);
      JSONArray delivered=row==null?null:row.optJSONArray("delivered");
      if (delivered==null) return false;
      JSONArray remaining=new JSONArray();
      boolean found=false;
      for(int i=0;i<delivered.length();i++) {
        long t=delivered.optLong(i,0L);
        if(t==at) found=true; else remaining.put(t);
      }
      if(!found) return false;
      int notificationId=requestId(id,at);
      NotificationManager manager=(NotificationManager)ctx.getSystemService(Context.NOTIFICATION_SERVICE);
      if(manager==null) return false;
      if(!ctx.getSharedPreferences("lubanote_sticky_notifications_683au",Context.MODE_PRIVATE)
          .edit().remove("n_"+notificationId).commit()) return false;
      manager.cancel(notificationId);
      LubaNoteNotificationQueue699DCW.remove(ctx,notificationId,false);
      row.put("delivered",remaining);
      records.put(id,row);
      if(!ctx.getSharedPreferences(PREF,Context.MODE_PRIVATE).edit()
          .putString(RECORDS,records.toString()).commit()) return false;
      diag692X(ctx,"REMOTE_RESOLVE_699DAQ",id,at,"exact_delivery_removed");
      return true;
    } catch(Exception ignored) {return false;}
  }

  // GC10B: server-owned Google occurrences share the proven native alarm and
  // delivered queue. They never enter the note-sync handoff or note-ID API.
  private static final String GOOGLE_OWNER="googleOwnerGC10B";
  private static final String GOOGLE_REVISION="googleRevisionGC10B";
  private static final String GOOGLE_STAGE="googleStageGC10B";
  private static boolean googleIdGC10B(String id) {return id!=null && id.matches("gc10b:[0-9a-f]{40}");}
  private static boolean googleOwnedGC10B(Context ctx, JSONObject row) {
    String owner=ctx.getSharedPreferences(PREF,Context.MODE_PRIVATE).getString(GOOGLE_OWNER,"");
    return row!=null&&!owner.isEmpty()&&owner.equals(row.optString(GOOGLE_OWNER,""));
  }
  private static void collectGoogleCancelGC10B(java.util.List<String[]> list,String id,JSONObject row) {
    for(String key:new String[]{"times","delivered"}) {
      JSONArray a=row.optJSONArray(key);
      if(a!=null)for(int j=0;j<a.length();j++) {
        long at=a.optLong(j,0);if(at>0)list.add(new String[]{id,Long.toString(at)});
      }
    }
  }
  static synchronized boolean bindGoogleOwnerGC10B(Context ctx,String owner) {
    if(owner==null||(!owner.isEmpty()&&!owner.matches("[0-9a-f]{16}")))return false;
    SharedPreferences p=ctx.getSharedPreferences(PREF,Context.MODE_PRIVATE);
    if(owner.equals(p.getString(GOOGLE_OWNER,"")))return true;
    JSONObject rows=load(ctx);JSONArray ids=rows.names();
    java.util.List<String[]> cancelList=new java.util.ArrayList<>();
    if(ids!=null)for(int i=0;i<ids.length();i++){
      String id=ids.optString(i,"");if(!googleIdGC10B(id))continue;
      JSONObject row=rows.optJSONObject(id);
      if(row!=null)collectGoogleCancelGC10B(cancelList,id,row);
      rows.remove(id);
    }
    if(!p.edit().putString(GOOGLE_OWNER,owner).remove(GOOGLE_REVISION)
      .remove(GOOGLE_STAGE).putString(RECORDS,rows.toString()).commit())return false;
    for(String[] pair:cancelList)cancel(ctx,pair[0],Long.parseLong(pair[1]),"GC10B_OWNER_CHANGED");
    return true;
  }
  static synchronized long googleStartGC10B(Context ctx,String id,long at) {
    if(!googleIdGC10B(id))return 0L;
    JSONObject row=load(ctx).optJSONObject(id);
    return googleOwnedGC10B(ctx,row)&&isDeliveredTap699AB(ctx,id,at)?row.optLong("googleStartAt",0L):0L;
  }
  // Chunks may arrive in any order. Never reconcile a partial snapshot.
  // An old in-flight FCM message cannot revive an earlier revision.
  static synchronized void applyGoogleGC10B(Context ctx,java.util.Map<String,String> data) {
    try {
      SharedPreferences p=ctx.getSharedPreferences(PREF,Context.MODE_PRIVATE);
      String owner=data.get("owner");
      if(owner==null||owner.isEmpty()||!owner.equals(p.getString(GOOGLE_OWNER,"")))return;
      long rev=Long.parseLong(data.get("revision"));
      int part=Integer.parseInt(data.get("part")),total=Integer.parseInt(data.get("total"));
      String chunk=data.get("rows");
      if(rev<=p.getLong(GOOGLE_REVISION,0L)||rev>System.currentTimeMillis()+300000L||
        total<1||total>12||part<0||part>=total||chunk==null||chunk.length()>3500)return;
      JSONObject stage=new JSONObject(p.getString(GOOGLE_STAGE,"{}"));
      long staged=stage.optLong("revision",0L);
      if(rev<staged)return;
      if(rev!=staged)stage=new JSONObject().put("revision",rev).put("total",total).put("parts",new JSONObject());
      if(stage.optInt("total")!=total)return;
      JSONObject parts=stage.getJSONObject("parts");parts.put(Integer.toString(part),new JSONArray(chunk));
      if(parts.length()!=total){p.edit().putString(GOOGLE_STAGE,stage.toString()).commit();return;}
      java.util.LinkedHashMap<String,JSONObject> fresh=new java.util.LinkedHashMap<>();
      long now=System.currentTimeMillis();
      for(int k=0;k<total;k++){
        JSONArray arr=parts.getJSONArray(Integer.toString(k));
        for(int j=0;j<arr.length();j++){
          JSONArray a=arr.getJSONArray(j);
          if(a.length()!=4)return;
          String id=a.getString(0);long start=a.getLong(1),at=a.getLong(2);String title=a.getString(3);
          if(!googleIdGC10B(id)||fresh.containsKey(id)||at<=0||start-at<60000L||start-at>86400000L||
             start>now+2*86400000L||title.length()>100||fresh.size()>=80)return;
          if(start<=now)continue;
          fresh.put(id,new JSONObject().put("googleStartAt",start).put("googleAt",at)
             .put(GOOGLE_OWNER,owner).put("title",title.isEmpty()?"Google Kalendář":title)
             .put("preview","Google Kalendář · začátek "+new java.text.SimpleDateFormat("d. M. HH:mm",new java.util.Locale("cs","CZ")).format(new java.util.Date(start))));
        }
      }
      JSONObject rows=load(ctx);JSONArray ids=rows.names();
      java.util.List<String[]> cancelList=new java.util.ArrayList<>();
      if(ids!=null)for(int i=0;i<ids.length();i++){
        String id=ids.optString(i,"");if(!googleIdGC10B(id))continue;
        JSONObject old=rows.optJSONObject(id);JSONObject next=fresh.get(id);
        if(old==null){rows.remove(id);continue;}
        if(next!=null&&googleOwnedGC10B(ctx,old)&&old.optLong("googleAt")==next.optLong("googleAt")&&
          old.optLong("googleStartAt")==next.optLong("googleStartAt")){
          // Keep the already-delivered or dismissed occurrence, even on retry.
          next.put("times",old.optJSONArray("times")==null?new JSONArray():old.optJSONArray("times"));
          next.put("delivered",old.optJSONArray("delivered")==null?new JSONArray():old.optJSONArray("delivered"));
        }else if(next==null&&googleOwnedGC10B(ctx,old)&&old.optLong("googleStartAt")<=now){
          // Past meetings are not reintroduced; retain already-delivered alerts
          // until the user resolves them, just like ordinary LubaNote reminders.
          JSONArray due=old.optJSONArray("times");
          if(due!=null)for(int j=0;j<due.length();j++)if(due.optLong(j)>0)cancelList.add(new String[]{id,Long.toString(due.optLong(j))});
          old.put("times",new JSONArray());
          JSONArray delivered=old.optJSONArray("delivered");
          if(delivered==null||delivered.length()==0)rows.remove(id);
          continue;
        }else{
          collectGoogleCancelGC10B(cancelList,id,old);rows.remove(id);
        }
      }
      for(java.util.Map.Entry<String,JSONObject> entry:fresh.entrySet()){
        JSONObject row=entry.getValue();long at=row.optLong("googleAt");
        if(!row.has("times"))row.put("times",at>=now-600000L?new JSONArray().put(at):new JSONArray());
        if(!row.has("delivered"))row.put("delivered",new JSONArray());
        rows.put(entry.getKey(),row);
      }
      if(!p.edit().putLong(GOOGLE_REVISION,rev).remove(GOOGLE_STAGE)
        .putString(RECORDS,rows.toString()).commit())return;
      for(String[] pair:cancelList)cancel(ctx,pair[0],Long.parseLong(pair[1]),"GC10B_SNAPSHOT_CHANGED");
      for(java.util.Map.Entry<String,JSONObject> entry:fresh.entrySet()){
        JSONArray times=entry.getValue().optJSONArray("times");
        if(times==null||times.length()==0)continue;
        long at=times.optLong(0);long current=System.currentTimeMillis();
        if(at<=current&&entry.getValue().optLong("googleStartAt")>current)fire(ctx,entry.getKey(),at);
        else if(at>current)schedule(ctx,entry.getKey(),at);
      }
      diag692X(ctx,"GC10B_SNAPSHOT",null,0,"rows="+fresh.size()+" chunks="+total);
    }catch(Exception ignored){ /* never mutate from malformed or partial FCM */ }
  }

  static synchronized void apply(Context ctx, java.util.Map<String,String> data) {
    final String id=data.get("noteId");
    if(googleIdGC10B(id))return; // reserved for the authenticated Google snapshot route
    final String owner=data.get("owner");
    if (id==null || !id.matches("[a-zA-Z0-9_:-]{1,128}") || owner==null || !owner.matches("[0-9a-f]{16}")) return;
    final long revision;
    try {revision=Long.parseLong(data.get("revision"));} catch (Exception e) {return;}
    if (revision<=0) return;
    try {
      JSONArray times=new JSONArray(data.get("at"));
      JSONArray ids=new JSONArray(data.get("cancel"));
      if (times.length()>48 || ids.length()>128) return;
      SharedPreferences pref=ctx.getSharedPreferences(PREF,Context.MODE_PRIVATE);
      String oldOwner=pref.getString(OWNER,"");
      JSONObject records=load(ctx);
      if (!oldOwner.isEmpty() && !oldOwner.equals(owner)) {
        // An ordinary note owner's first FCM update after login must not erase
        // a Google snapshot that was already bound to this same new owner.
        JSONObject keepGoogle=new JSONObject(),discard=new JSONObject();
        JSONArray keys=records.names();
        if(keys!=null)for(int j=0;j<keys.length();j++){
          String key=keys.optString(j,"");JSONObject value=records.optJSONObject(key);
          if(value==null)continue;
          if(googleIdGC10B(key)&&googleOwnedGC10B(ctx,value)&&owner.equals(value.optString(GOOGLE_OWNER,"")))keepGoogle.put(key,value);
          else discard.put(key,value);
        }
        clearRecords(ctx,discard);
        records=keepGoogle;
      }
      JSONObject existing=records.optJSONObject(id);
      if (oldOwner.equals(owner) && existing!=null && existing.optLong("revision",0)>=revision) return;
      HashSet<Long> requested=new HashSet<>();
      final long now=System.currentTimeMillis();
      for (int i=0;i<times.length();i++) {
        if (!(times.opt(i) instanceof Number)) return;
        long at=times.getLong(i);
        if (at>now+500 && at<=now+MAX_FUTURE) requested.add(at);
      }
      for (int i=0;i<ids.length();i++) {
        if (!(ids.opt(i) instanceof Number)) return;
        int value=ids.getInt(i);
        if (value<=0 || value>2147483647) return;
      }
      if (existing!=null) {
        JSONArray previous=existing.optJSONArray("times");
        if (previous!=null) for (int i=0;i<previous.length();i++) cancel(ctx,id,previous.optLong(i,0),"FCM_REVISION_REPLACED");
        JSONArray delivered=existing.optJSONArray("delivered");
        if (delivered!=null) for (int i=0;i<delivered.length();i++) cancel(ctx,id,delivered.optLong(i,0),"FCM_REVISION_DELIVERED");
      }
      // 692V: Web-side numeric IDs cannot identify APK-side alarms safely.
      // Clean only APK-local records verified to belong to this exact note.
      cancelObsoleteLocal692V(ctx,id,requested);
      // 692W: FCM exact alarm has priority. Do not suppress it based on the
      // existence of a Capacitor PendingIntent (which may deliver late).
      // First arm the remote alarm; only then remove matching local alarms.
      // The normal foreground sync rebuilds local alarms and acknowledges the
      // handoff by clearing the future remote alarms.
      // FCM 699W: reserve ONE physical alarm. Remaining Planner dates stay
      // in the private JSON queue and are armed by the alarm receiver.
      JSONObject recurrence=null;
      long recurrenceBase=0L, recurrenceNext=0L;
      try {
        String text=data.get("repeat");
        if(text!=null && !text.isEmpty()) {
          JSONObject parsed=new JSONObject(text);
          long base=Long.parseLong(data.get("baseAt"));
          if(LubaNoteRecurrence699W.valid(parsed) && base>0L) {
            recurrence=parsed;
            recurrenceBase=base;
            recurrenceNext=LubaNoteRecurrence699W.next(base,parsed,now);
            if(recurrenceNext>now+500L && recurrenceNext<=now+MAX_FUTURE)
              requested.add(recurrenceNext);
            else recurrence=null;
          }
        }
      } catch(Exception ignored) {recurrence=null;}
      java.util.ArrayList<Long> sorted=new java.util.ArrayList<>(requested);
      java.util.Collections.sort(sorted);
      JSONArray safe=new JSONArray();
      for(Long t:sorted) safe.put(t);
      JSONObject fresh=new JSONObject();
      fresh.put("revision",revision);
      // Keep the APK-owned ordinary note in the SAME PendingIntent slot.
      // Remote changes supersede a previous local timestamp; a subsequent
      // foreground reconcile can set the new local timestamp.
      long localAt=existing==null?0L:existing.optLong("localAt692Z",0L);
      if(localAt>now && requested.contains(localAt)) {
        fresh.put("localAt692Z",localAt);
        fresh.put("localId692Z",existing.optInt("localId692Z",0));
      }
      fresh.put("times",safe);
      if(recurrence!=null) {
        fresh.put("recurringRule699W",recurrence);
        fresh.put("recurringBaseAt699W",recurrenceBase);
        fresh.put("recurringNextAt699W",recurrenceNext);
      }
      // Preview is bound to the authenticated account's FCM projection.
      fresh.put("title",data.get("title") == null ? "" : data.get("title"));
      fresh.put("preview",data.get("preview") == null ? "" : data.get("preview"));
      records.put(id,fresh);
      // Synchronous persistence so an app kill or reboot cannot discard alarms.
      pref.edit().putString(OWNER,owner).putString(RECORDS,records.toString()).commit();
      boolean armed=armHead(ctx,id,fresh);
      // 699W: preserve old route if the new OS alarm could NOT be armed.
      // Local Capacitor alarms must never be cancelled before native success.
      boolean localChanged=false;
      if(armed) {
      JSONObject local=localIndex692V(ctx);
      JSONArray localKeys=local.names();
      if(localKeys!=null) for(int i=0;i<localKeys.length();i++) {
        String key=localKeys.optString(i,"");
        JSONObject entry=local.optJSONObject(key);
        if(entry==null || !id.equals(entry.optString("noteId",""))) continue;
        long at=entry.optLong("at",0L);
        if(!requested.contains(at)) continue;
        int localId=entry.optInt("id",0);
        if(validLocalId692V(localId)) {
          diag696Z(ctx,"CAPACITOR_CANCEL",id,at,"reason=FCM_SAME_TARGET localId="+localId);
          cancelCapacitor(ctx,localId);
          local.remove(key);
          localChanged=true;
        }
      }
      if(localChanged) saveLocalIndex692V(ctx,local);
      }
      diag692X(ctx,"FCM_UPDATE_ACCEPTED",id,0,
          "queued="+safe.length()+" armedOne="+armed+" localCancelled="+localChanged);
      diag696Z(ctx,"FCM_UPDATE",id,0,"scheduled="+safe.length()+" localCancelled="+localChanged);
    } catch (Exception ignored) { /* malformed FCM data must never crash app */ }
  }

  /** 699W one-time / idempotent upgrade cleanup. Old 692O may have
   * 32-48 alarm slots for a single note. Keep the saved JSON queue (so no
   * dates are lost) but physically cancel all except the nearest one.
   * Never touch delivered notifications or the separate Capacitor route. */
  static synchronized void compactLegacyRemote699W(Context ctx) {
    JSONObject records=load(ctx);
    JSONArray keys=records.names();
    if(keys==null) return;
    long now=System.currentTimeMillis();
    int removed=0, preserved=0;
    for(int i=0;i<keys.length();i++) {
      String id=keys.optString(i,"");
      if(!validNote692V(id)) continue;
      JSONObject row=records.optJSONObject(id);
      if(row==null) continue;
      if(googleIdGC10B(id)&&!googleOwnedGC10B(ctx,row))continue;
      long head=earliest(row,now);
      JSONArray times=row.optJSONArray("times");
      if(times!=null) for(int j=0;j<times.length();j++) {
        long at=times.optLong(j,0L);
        if(at>now && at!=head) {
          // No disk writes or notification deletion per item during startup.
          // Only a future remote PendingIntent is removed. JSON remains.
          try {
            PendingIntent pi=intent(ctx,id,at,PendingIntent.FLAG_NO_CREATE);
            if(pi!=null) {
              AlarmManager manager=(AlarmManager)ctx.getSystemService(Context.ALARM_SERVICE);
              if(manager!=null) manager.cancel(pi);
              pi.cancel();
              removed++;
            }
          } catch(RuntimeException ignored) { /* best-effort cleanup */ }
        }
      }
      if(head>0) {
        armHead(ctx,id,row);
        preserved++;
      }
    }
    diag692X(ctx,"699W_LEGACY_COMPACT",null,0,
      "cancelledExtra="+removed+" nearestNotes="+preserved);
  }

  static synchronized void restoreOnBoot(Context ctx) {
    JSONObject records=load(ctx);
    JSONArray keys=records.names();
    if(keys==null) return;
    long now=System.currentTimeMillis();
    for(int i=0;i<keys.length();i++) {
      String id=keys.optString(i,"");
      if(!validNote692V(id)) continue;
      JSONObject row=records.optJSONObject(id);
      if(row==null) continue;
      if(googleIdGC10B(id)&&!googleOwnedGC10B(ctx,row))continue;
      JSONObject rule=row.optJSONObject("recurringRule699W");
      long oldNext=row.optLong("recurringNextAt699W",0L);
      if(LubaNoteRecurrence699W.valid(rule) && oldNext<=now) {
        long next=LubaNoteRecurrence699W.next(row.optLong("recurringBaseAt699W",0L),rule,now);
        JSONArray previous=row.optJSONArray("times");
        JSONArray future=new JSONArray();
        if(previous!=null) for(int j=0;j<previous.length();j++) {
          long t=previous.optLong(j,0L);
          if(t>now && t!=oldNext) future.put(t);
        }
        if(next>now) future.put(next);
        try {
          row.put("times",future);
          row.put("recurringNextAt699W",next);
          if(row.has("localAt692Z")) row.put("localAt692Z",next);
          records.put(id,row);
        } catch(Exception ignored) {}
      }
      armHead(ctx,id,row);
    }
    save(ctx,records);
  }

  static synchronized void fire(Context ctx, String id, long at) {
    if (id==null || at<=0) return;
    diag692X(ctx,"REMOTE_RECEIVER_FIRED",id,at,"native_broadcast");
    diag696Z(ctx,"FIRED",id,at,"native_broadcast");
    JSONObject records=load(ctx);
    JSONObject row=records.optJSONObject(id);
    JSONArray times=row==null?null:row.optJSONArray("times");
    if (times==null) return;
    if(googleIdGC10B(id)&&(!googleOwnedGC10B(ctx,row)||row.optLong("googleStartAt",0L)<=System.currentTimeMillis())){
      try {row.put("times",new JSONArray());records.put(id,row);save(ctx,records);}catch(Exception ignored){}
      return; // never notify after the meeting has begun or after sign-out
    }
    boolean present=false;
    JSONArray rest=new JSONArray();
    for(int i=0;i<times.length();i++) {
      long value=times.optLong(i,0);
      if (value==at) present=true;
      else if(value>System.currentTimeMillis()) rest.put(value);
    }
    if (!present) {
      diag692X(ctx,"REMOTE_FIRE_IGNORED",id,at,"not_in_pending_record");
      diag696Z(ctx,"FIRE_IGNORED",id,at,"reason=NOT_IN_PENDING_RECORD");
      return;
    }

    // 692Z-B: Never deliver a native reminder before its persisted due time.
    // A stale PendingIntent, a clock correction, or unexpected early broadcast
    // must not consume the pending record or show a notification prematurely.
    // Validate record membership ABOVE before rearming, so an old/cancelled
    // broadcast cannot revive a dismissed reminder.
    long now692ZB = System.currentTimeMillis();
    if (now692ZB < at) {
      long earlyMs692ZB = at - now692ZB;
      diag692X(ctx,"REMOTE_EARLY_BLOCK_692ZB",id,at,
          "earlyMs="+earlyMs692ZB+" rearm_attempt");
      try {
        schedule(ctx,id,at);
      } catch (RuntimeException error) {
        // Do not crash the application/receiver; preserve the pending record.
        diag692X(ctx,"REMOTE_EARLY_REARM_ERROR_692ZB",id,at,
            "native_alarm_schedule_failed");
      }
      return;
    }

    final boolean recurringDelivery699DCW3=at==row.optLong("recurringNextAt699W",0L) &&
      LubaNoteRecurrence699W.valid(row.optJSONObject("recurringRule699W"));
    try {
      JSONArray delivered=row.optJSONArray("delivered");
      if (delivered==null) delivered=new JSONArray();
      delivered.put(at);
      // Only the recurrence's current occurrence advances the native chain.
      // A Planner alert on the same parent note is not a repeat event.
      JSONObject rule=row.optJSONObject("recurringRule699W");
      if(at==row.optLong("recurringNextAt699W",0L) &&
         LubaNoteRecurrence699W.valid(rule)) {
        long next=LubaNoteRecurrence699W.next(
          row.optLong("recurringBaseAt699W",0L),rule,Math.max(at,System.currentTimeMillis()));
        if(next>System.currentTimeMillis()+500L && next<=System.currentTimeMillis()+MAX_FUTURE) {
          boolean exists=false;
          for(int j=0;j<rest.length();j++) if(rest.optLong(j,0L)==next) exists=true;
          if(!exists) rest.put(next);
        }
        row.put("recurringNextAt699W",next);
        if(row.has("localAt692Z")) row.put("localAt692Z",next);
      }
      row.put("times",rest);
      row.put("delivered",delivered);
      records.put(id,row);
      save(ctx,records);
      // Fire-and-arm the NEXT only. The rest stays as native metadata.
      armHead(ctx,id,row);
    } catch(Exception ignored) {}
    if(Build.VERSION.SDK_INT>=33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) return;
    NotificationManager manager=(NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
    if(manager==null) return;
    if(Build.VERSION.SDK_INT>=26) {
      NotificationChannel channel=new NotificationChannel(CHANNEL,"Připomínky",NotificationManager.IMPORTANCE_HIGH);
      manager.createNotificationChannel(channel);
    }
    // 699AB: Open MainActivity directly for newly posted native reminders.
    // The previous noHistory trampoline could return to a warm APK without
    // delivering its tap marker to the existing WebView. MainActivity saves
    // the identifiers BEFORE dispatching the same 692T/699Y JS workflow.
    // Keep LubaNoteRemoteOpen692T installed for older posted notifications.
    Intent open=new Intent(ctx,MainActivity.class);
    open.putExtra("lubanote_remote_direct_tap_699AB",true);
    open.putExtra(LubaNoteRemoteOpen692T.NOTE,id);
    open.putExtra(LubaNoteRemoteOpen692T.AT,at);
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK |
        Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    int flags=PendingIntent.FLAG_UPDATE_CURRENT|(Build.VERSION.SDK_INT>=23?PendingIntent.FLAG_IMMUTABLE:0);
    PendingIntent tap=PendingIntent.getActivity(ctx,requestId(id,at),open,flags);
    // Exactly the same 683AZ first-delivery contract as local notifications:
    // Mi Fitness can read the initial non-ongoing notification; if swiped,
    // LubaNoteStickyDismissReceiver restores it silently as ongoing.
    JSONObject payload=new JSONObject();
    try {
      JSONObject extra=new JSONObject();
      extra.put("lubanoteType","note");
      extra.put("taskId",id);
      payload.put("id",requestId(id,at));
      payload.put("title",row.optString("title", "LubaNote – připomínka"));
      payload.put("body",row.optString("preview", "Máš naplánovanou připomínku."));
      payload.put("largeBody",row.optString("preview", ""));
      payload.put("channelId",CHANNEL);
      payload.put("autoCancel",false);
      payload.put("extra",extra);
    } catch(Exception ignored) {return;}
    Intent deleted=new Intent(ctx,LubaNoteStickyDismissReceiver.class);
    deleted.putExtra(LubaNoteStickyDismissReceiver.PAYLOAD,payload.toString());
    deleted.putExtra(LubaNoteStickyDismissReceiver.OPEN,tap);
    PendingIntent onSwipe=PendingIntent.getBroadcast(ctx,requestId(id,at),deleted,flags);
    ctx.getSharedPreferences("lubanote_sticky_notifications_683au",Context.MODE_PRIVATE)
        .edit().putBoolean("n_" + requestId(id,at),true).commit();
    Notification.Builder builder=Build.VERSION.SDK_INT>=26
        ?new Notification.Builder(ctx,CHANNEL):new Notification.Builder(ctx);
    builder.setSmallIcon(R.drawable.ic_stat_lubanote)
        .setContentTitle(row.optString("title", "").isEmpty() ? "LubaNote – připomínka" : row.optString("title"))
        .setContentText(row.optString("preview", "").isEmpty() ? "Máš naplánovanou připomínku." : row.optString("preview"))
        .setContentIntent(tap)
        .setDeleteIntent(onSwipe)
        .setAutoCancel(false)
        .setWhen(at)
        .setShowWhen(true)
        .setCategory(Notification.CATEGORY_REMINDER);
    if(Build.VERSION.SDK_INT<26) builder.setDefaults(Notification.DEFAULT_ALL);
    Notification first=builder.build();
    if(!LubaNoteNotificationQueue699DCW.postRemote(ctx,requestId(id,at),first,id,at,recurringDelivery699DCW3))
      manager.notify(requestId(id,at),first);
    diag692X(ctx,"REMOTE_NOTIFICATION_POSTED",id,at,"notificationId="+requestId(id,at));
    diag696Z(ctx,"POSTED",id,at,"notificationId="+requestId(id,at));
  }
}


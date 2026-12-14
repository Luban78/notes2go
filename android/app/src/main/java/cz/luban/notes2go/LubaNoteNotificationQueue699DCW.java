package cz.luban.notes2go;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 699D-CW: experimental delivered-reminder projection. Never changes AlarmManager
 * or recurrence. Durable ledger contains only technical routing metadata, not note text.
 * All ledger mutations and notification projection share the existing alarm lock.
 */
public final class LubaNoteNotificationQueue699DCW {
  private static final String PREF="lubanote_delivered_699dcw";
  private static final String ROWS="rows";
  static final String ACTION="cz.luban.notes2go.DELIVERED_DISMISS_699DCW";
  static final String EXTRA_ID="queueId699DCW";
  private static final int SUMMARY=-6990400;
  private static final String GROUP="lubanote_reminders_699dcw";
  private static final Map<Integer,String> titles=new HashMap<>();
  private LubaNoteNotificationQueue699DCW() {}

  private static NotificationManager manager(Context c) {
    return (NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);
  }
  private static SharedPreferences prefs(Context c) {
    return c.getSharedPreferences(PREF,Context.MODE_PRIVATE);
  }
  private static LinkedHashMap<Integer,JSONObject> read(Context c) throws Exception {
    LinkedHashMap<Integer,JSONObject> rows=new LinkedHashMap<>();
    JSONArray a=new JSONArray(prefs(c).getString(ROWS,"[]"));
    for(int i=0;i<a.length();i++) {
      JSONObject row=a.getJSONObject(i);
      int id=row.optInt("id",0);
      if(id>0 && LubaNoteStickyPlugin.jeAktivni(c,id)) rows.put(id,row);
    }
    return rows;
  }
  private static boolean save(Context c,LinkedHashMap<Integer,JSONObject> rows) {
    JSONArray a=new JSONArray();
    for(JSONObject row:rows.values()) a.put(row);
    return prefs(c).edit().putString(ROWS,a.toString()).commit();
  }
  private static boolean reminder(Notification n) {
    return n!=null && Build.VERSION.SDK_INT>=26 && "reminders".equals(n.getChannelId())
      && (n.flags & Notification.FLAG_GROUP_SUMMARY)==0;
  }
  private static JSONObject technicalExtra(JSONObject source) throws Exception {
    JSONObject in=source==null?null:source.optJSONObject("extra");
    JSONObject out=new JSONObject();
    if(in!=null) {
      for(String key:new String[]{"lubanoteType","taskId","sourceNoteId","plannedItemId"}) {
        String value=in.optString(key,"");
        if(value.matches("[a-zA-Z0-9_:-]{1,128}")) out.put(key,value);
      }
      if(in.optBoolean("recurring",false)) out.put("recurring",true);
    }
    return out;
  }
  private static JSONObject localRow(int id,long at,JSONObject source) throws Exception {
    return new JSONObject().put("id",id).put("at",at).put("route","local")
      .put("extra",technicalExtra(source));
  }
  private static JSONObject remoteRow(int id,long at,String note) throws Exception {
    return new JSONObject().put("id",id).put("at",at).put("route","remote")
      .put("noteId",note);
  }
  private static void rememberTitle(int id,Notification n) {
    if(n==null || n.extras==null) return;
    CharSequence t=n.extras.getCharSequence(Notification.EXTRA_TITLE);
    if(t!=null && t.length()>0) titles.put(id,t.toString());
  }
  private static void adopt(Context c,LinkedHashMap<Integer,JSONObject> rows,
      StatusBarNotification[] active) throws Exception {
    // Migration: only already-visible, registered reminders; no future alarms.
    java.util.Arrays.sort(active,java.util.Comparator.comparingLong(StatusBarNotification::getPostTime));
    for(StatusBarNotification sbn:active) {
      int id=sbn.getId();
      if(id<=0 || sbn.getTag()!=null || !reminder(sbn.getNotification())
          || !LubaNoteStickyPlugin.jeAktivni(c,id)) continue;
      rememberTitle(id,sbn.getNotification());
      if(rows.containsKey(id)) continue;
      JSONObject remote=LubaNoteRemoteAlarm692O.legacyDelivered699DCW(c,id);
      JSONObject row=remote!=null?remote:localRow(id,sbn.getNotification().when,null);
      rows.put(id,row);
      rememberTitle(id,sbn.getNotification());
    }
  }
  private static void recoverHidden(Context c,LinkedHashMap<Integer,JSONObject> rows) {
    LinkedHashMap<Integer,JSONObject> recovered=new LinkedHashMap<>();
    for(JSONObject row:LubaNoteRemoteAlarm692O.recoverDelivered699DCW(c))
      recovered.put(row.optInt("id"),row);
    List<Integer> order=LubaNoteNotificationPolicy699DCW.prependMissing(
      new ArrayList<>(recovered.keySet()),new ArrayList<>(rows.keySet()));
    LinkedHashMap<Integer,JSONObject> merged=new LinkedHashMap<>();
    for(int id:order) {
      JSONObject row=rows.containsKey(id)?rows.get(id):recovered.get(id);
      JSONObject proof=recovered.get(id);
      if(proof!=null && proof.optBoolean("recurring",false) &&
          "remote".equals(row.optString("route"))) {
        try {row.put("recurring",true);} catch(Exception ignored) {}
      }
      merged.put(id,row);
    }
    rows.clear();rows.putAll(merged);
  }
  private static String recurringGroup(JSONObject row) {
    if("remote".equals(row.optString("route")) && row.optBoolean("recurring",false))
      return row.optString("noteId","");
    JSONObject extra=row.optJSONObject("extra");
    if(extra!=null && "note".equals(extra.optString("lubanoteType")) &&
        extra.optBoolean("recurring",false)) return extra.optString("taskId","");
    return "";
  }
  // Persist the replacement before removing old system alerts. Keep native
  // delivered history and future alarms untouched; retire only old sticky IDs
  // for a verified repeat. An unknown or Planner occurrence is never retired.
  private static boolean persistCurrent(Context c,NotificationManager nm,
      LinkedHashMap<Integer,JSONObject> rows,int fresh) {
    Map<Integer,String> groups=new LinkedHashMap<>();
    Map<Integer,Long> times=new HashMap<>();
    for(JSONObject row:rows.values()) {
      int id=row.optInt("id");
      groups.put(id,recurringGroup(row));
      times.put(id,row.optLong("at"));
    }
    List<Integer> obsolete=LubaNoteNotificationPolicy699DCW.superseded(groups,times,fresh);
    if(obsolete.isEmpty()) return save(c,rows);
    LinkedHashMap<Integer,JSONObject> current=new LinkedHashMap<>(rows);
    for(int id:obsolete) current.remove(id);
    if(!save(c,current)) return false;
    SharedPreferences.Editor sticky=c.getSharedPreferences(
      "lubanote_sticky_notifications_683au",Context.MODE_PRIVATE).edit();
    for(int id:obsolete) sticky.remove("n_"+id);
    if(!sticky.commit()) {
      // Do not cancel any displayed reminder when durable retirement fails.
      save(c,rows);
      return false;
    }
    rows.clear();rows.putAll(current);
    for(int id:obsolete) {nm.cancel(id);titles.remove(id);}
    return true;
  }
  private static int other(LinkedHashMap<Integer,JSONObject> rows,StatusBarNotification[] active) {
    int n=0;
    for(StatusBarNotification s:active)
      if(s.getId()!=SUMMARY && (s.getTag()!=null || !rows.containsKey(s.getId()))) n++;
    return n;
  }
  private static List<Integer> visible(LinkedHashMap<Integer,JSONObject> rows,StatusBarNotification[] active) {
    return LubaNoteNotificationPolicy699DCW.visible(new ArrayList<>(rows.keySet()),other(rows,active));
  }
  private static PendingIntent dismiss(Context c,int id) {
    Intent i=new Intent(c,LubaNoteStickyDismissReceiver.class).setAction(ACTION)
      .setData(Uri.parse("lubanote://delivered-dismiss/"+id)).putExtra(EXTRA_ID,id);
    return PendingIntent.getBroadcast(c,id,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  }
  static Intent openIntent(Context c,JSONObject row) throws Exception {
    int id=row.getInt("id");
    Intent i=new Intent(c,MainActivity.class);
    i.setData(Uri.parse("lubanote://delivered-open/"+id));
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
    if("remote".equals(row.optString("route"))) {
      i.putExtra("lubanote_remote_direct_tap_699AB",true);
      i.putExtra(LubaNoteRemoteOpen692T.NOTE,row.getString("noteId"));
      i.putExtra(LubaNoteRemoteOpen692T.AT,row.getLong("at"));
    } else {
      JSONObject payload=new JSONObject().put("id",id).put("channelId","reminders")
        .put("autoCancel",false).put("extra",row.optJSONObject("extra"));
      i.setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
      i.putExtra("LocalNotificationId",id);
      i.putExtra("LocalNotificationUserAction","tap");
      i.putExtra("LocalNotficationObject",payload.toString());
      i.putExtra("LocalNotificationRepeating",false);
    }
    return i;
  }
  private static String title(Context c,JSONObject row) {
    String t=titles.get(row.optInt("id"));
    if((t==null || t.isEmpty()) && "remote".equals(row.optString("route")))
      t=LubaNoteRemoteAlarm692O.deliveredTitle699DCW(c,row.optString("noteId"));
    return t==null || t.isEmpty()?"LubaNote – připomínka":t;
  }
  // CW7: presentation only. The occurrence timestamp in the ledger is the
  // scheduled time for native remote alarms, and the original notification
  // timestamp for local notifications. Never derive it from a restore time.
  private static final String DATE_LABEL="lubanoteReminderDate699DCW7";
  private static String dateLabel(JSONObject row) {
    long at=row.optLong("at",0L);
    if(at<=0L) return "Datum a čas nezjištěny";
    return new java.text.SimpleDateFormat("d. M. yyyy · HH:mm",new java.util.Locale("cs","CZ"))
      .format(new java.util.Date(at));
  }
  private static String datedText(String date,CharSequence original,String previousDate) {
    String preview=original==null?"":original.toString().trim();
    // Strip our own old prefix so a refresh (including a timezone change)
    // cannot repeatedly prepend dates or discard a real note preview.
    if(!previousDate.isEmpty()) {
      if(preview.equals(previousDate)) preview="";
      else if(preview.startsWith(previousDate+" — "))
        preview=preview.substring(previousDate.length()+3);
    }
    if(preview.equals("Máš naplánovanou připomínku.") ||
        preview.equals("Nevyřízená připomínka – klepnutím ji otevřeš."))
      preview="";
    return preview.isEmpty()?date:date+" — "+preview;
  }
  private static android.os.Bundle dateMetadata(String date) {
    android.os.Bundle b=new android.os.Bundle();
    b.putString(DATE_LABEL,date);
    return b;
  }
  // Keep the original notification's routing, channel, actions and timing.
  private static Notification grouped(Context c,Notification original,boolean fresh,JSONObject row) {
    String date=dateLabel(row);
    android.os.Bundle extras=original.extras;
    String previousDate=extras==null?"":extras.getString(DATE_LABEL,"");
    Notification.Builder builder=Notification.Builder.recoverBuilder(c,original)
      .setGroup(GROUP).setGroupSummary(false)
      .setContentText(datedText(date,extras==null?null:extras.getCharSequence(Notification.EXTRA_TEXT),previousDate))
      .addExtras(dateMetadata(date));
    if(extras!=null && extras.getCharSequence(Notification.EXTRA_BIG_TEXT)!=null)
      builder.setStyle(new Notification.BigTextStyle().bigText(
        datedText(date,extras.getCharSequence(Notification.EXTRA_BIG_TEXT),previousDate)));
    if(fresh) builder.setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN);
    else builder.setOnlyAlertOnce(true).setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY);
    return builder.build();
  }
  private static Notification restored(Context c,JSONObject row) throws Exception {
    int id=row.getInt("id");
    PendingIntent tap=PendingIntent.getActivity(c,id,openIntent(c,row),
      PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    return new NotificationCompat.Builder(c,"reminders")
      .setSmallIcon(R.drawable.ic_stat_lubanote).setContentTitle(title(c,row))
      .setContentText(dateLabel(row)).addExtras(dateMetadata(dateLabel(row)))
      .setWhen(row.optLong("at",System.currentTimeMillis())).setShowWhen(true)
      .setContentIntent(tap).setDeleteIntent(dismiss(c,id)).setAutoCancel(false)
      .addAction(R.drawable.ic_stat_lubanote,"Správa připomínek",managementIntent(c))
      .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
      .setGroup(GROUP).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setCategory(NotificationCompat.CATEGORY_REMINDER).build();
  }
  private static PendingIntent managementIntent(Context c) {
    Intent i=new Intent(c,MainActivity.class)
      .setAction("cz.luban.notes2go.OPEN_DELIVERED_QUEUE_699DCW3")
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
    return PendingIntent.getActivity(c,SUMMARY,i,
      PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  }
  private static final String SUMMARY_TOTAL="lubanoteQueueTotal699DCW";
  private static final String SUMMARY_HIDDEN="lubanoteQueueHidden699DCW6";
  private static Notification summary(Context c,LinkedHashMap<Integer,JSONObject> rows,
      List<Integer> wanted,int hidden) {
    int total=rows.size();
    PendingIntent tap=managementIntent(c);
    NotificationCompat.InboxStyle style=new NotificationCompat.InboxStyle()
      .setBigContentTitle("Nevyřízené připomínky: "+total);
    for(int i=wanted.size()-1;i>=Math.max(0,wanted.size()-3);i--)
      style.addLine(title(c,rows.get(wanted.get(i))));
    if(hidden>0) style.setSummaryText("Další v seznamu: "+hidden);
    android.os.Bundle metadata=new android.os.Bundle();
    metadata.putInt(SUMMARY_TOTAL,total);
    metadata.putInt(SUMMARY_HIDDEN,hidden);
    metadata.putInt("queueUiVersion",6);
    return new NotificationCompat.Builder(c,"reminders")
      .setSmallIcon(R.drawable.ic_stat_lubanote).setContentTitle("Nevyřízené připomínky: "+total)
      .setContentText("Celkem: "+total+(hidden>0?" · dalších v seznamu: "+hidden:"")+" – klepnutím zobrazíš všechny.")
      .setStyle(style).setGroup(GROUP).setGroupSummary(true)
      .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
      // Report the complete unread count, not the physical child count.
      // SystemUI/launcher can still choose its own badge rendering.
      .setNumber(total).addExtras(metadata).setContentIntent(tap).setDeleteIntent(dismiss(c,SUMMARY))
      .setAutoCancel(false).setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build();
  }
  private static void removeOverflow(NotificationManager nm,LinkedHashMap<Integer,JSONObject> rows,
      List<Integer> wanted,StatusBarNotification[] active) {
    for(StatusBarNotification s:active)
      if(s.getTag()==null && rows.containsKey(s.getId()) && !wanted.contains(s.getId()))
        nm.cancel(s.getId()); // keep ledger and sticky registration
  }
  private static void finishProjection(Context c,NotificationManager nm,
      LinkedHashMap<Integer,JSONObject> rows,List<Integer> wanted,StatusBarNotification[] active,
      int posted,int force) {
    Set<Integer> present=new HashSet<>();
    int oldHidden=-1,oldTotal=-1,oldUi=-1,oldNumber=-1;
    boolean legacySummary=false;
    Map<Integer,Notification> existing=new HashMap<>();
    for(StatusBarNotification s:active) {
      if(s.getTag()!=null) continue;
      present.add(s.getId());
      existing.put(s.getId(),s.getNotification());
      if(s.getId()==SUMMARY) {
        legacySummary=!GROUP.equals(s.getNotification().getGroup()) ||
          !"reminders".equals(s.getNotification().getChannelId()) ||
          (s.getNotification().flags & Notification.FLAG_GROUP_SUMMARY)==0;
        oldNumber=s.getNotification().number;
        oldHidden=s.getNotification().extras.getInt(SUMMARY_HIDDEN,-1);
        oldTotal=s.getNotification().extras.getInt(SUMMARY_TOTAL,-1);
        oldUi=s.getNotification().extras.getInt("queueUiVersion",0);
      }
    }
    // The CW4 standalone card is not a group parent. Retire only that
    // presentation, not any reminder IDs, before publishing the group parent.
    if(legacySummary) nm.cancel(SUMMARY);
    if(posted>0) present.add(posted);
    boolean regrouped=false;
    for(int id:wanted) {
      if(id==posted) continue;
      Notification previous=existing.get(id);
      JSONObject row=rows.get(id);
      if(previous!=null && id!=force && GROUP.equals(previous.getGroup()) &&
          previous.extras!=null && dateLabel(row).equals(previous.extras.getString(DATE_LABEL))) continue;
      try {
        nm.notify(id,previous!=null?grouped(c,previous,false,row):restored(c,row));
        regrouped=true;
      } catch(Exception ignored) {}
    }
    int hidden=LubaNoteNotificationPolicy699DCW.hiddenCount(rows.size(),wanted.size());
    if(rows.isEmpty()) {
      nm.cancel(SUMMARY);
    } else if(legacySummary || regrouped || posted>0 || hidden!=oldHidden ||
        rows.size()!=oldTotal || rows.size()!=oldNumber || oldUi!=6 || force==SUMMARY) {
      // One real group parent, not an independent summary card. Always silent.
      nm.notify(SUMMARY,summary(c,rows,wanted,hidden));
    }
    titles.keySet().retainAll(rows.keySet());
  }
  private static boolean post(Context c,int id,Notification n,JSONObject row) {
    synchronized(LubaNoteRemoteAlarm692O.class) {
      NotificationManager nm=manager(c);
      if(nm==null || id<=0 || !reminder(n) || !LubaNoteStickyPlugin.jeAktivni(c,id)) return false;
      LinkedHashMap<Integer,JSONObject> rows;
      StatusBarNotification[] active;
      List<Integer> wanted;
      try {
        active=nm.getActiveNotifications();
        rows=read(c);
        adopt(c,rows,active);
        recoverHidden(c,rows);
        // Same ID is a new delivery (not a swipe restore). Keep it newest.
        rows.remove(id); rows.put(id,row); rememberTitle(id,n);
        if(!persistCurrent(c,nm,rows,id)) return false; // durable before eviction
        active=nm.getActiveNotifications();
        wanted=visible(rows,active);
        removeOverflow(nm,rows,wanted,active);
        n.deleteIntent=dismiss(c,id);
        // Keep the original notification and its first-delivery sound; append
        // a management action so even a single remaining alert is manageable.
        Notification.Action[] old=n.actions;
        int count=old==null?0:old.length;
        Notification.Action[] actions=old==null?new Notification.Action[1]:
          java.util.Arrays.copyOf(old,count+1);
        actions[count]=new Notification.Action.Builder(R.drawable.ic_stat_lubanote,
          "Správa připomínek",managementIntent(c)).build();
        n.actions=actions;
        n=grouped(c,n,true,row);
      } catch(Exception e) {return false;}
      // Preserve the exact first-delivery notification: channel, sound, tap, wearable flags.
      // Do not catch a platform notify failure and mark it as successfully posted.
      nm.notify(id,n);
      try {finishProjection(c,nm,rows,wanted,active,id,0);}
      catch(Exception ignored) {}
      return true;
    }
  }
  public static boolean postLocal(Context c,int id,Notification n,String source) {
    try {
      JSONObject payload=new JSONObject(source);
      JSONObject extra=technicalExtra(payload);
      String kind=extra.optString("lubanoteType","");
      if(payload.optBoolean("autoCancel",true) || !"reminders".equals(payload.optString("channelId"))
          || (!"note".equals(kind) && !"planned".equals(kind))) return false;
      return post(c,id,n,localRow(id,n.when,payload));
    } catch(Exception e) {return false;}
  }
  static boolean postRemote(Context c,int id,Notification n,String note,long at,boolean recurring) {
    try {
      JSONObject row=remoteRow(id,at,note);
      if(recurring) row.put("recurring",true);
      return post(c,id,n,row);
    } catch(Exception e) {return false;}
  }
  private static void reconcile(Context c,int force) throws Exception {
    NotificationManager nm=manager(c);
    if(nm==null || Build.VERSION.SDK_INT<26 || !nm.areNotificationsEnabled()) return;
    LinkedHashMap<Integer,JSONObject> rows=read(c);
    StatusBarNotification[] active=nm.getActiveNotifications();
    adopt(c,rows,active);
    recoverHidden(c,rows);
    if(!persistCurrent(c,nm,rows,0)) return;
    active=nm.getActiveNotifications();
    List<Integer> wanted=visible(rows,active);
    removeOverflow(nm,rows,wanted,active);
    finishProjection(c,nm,rows,wanted,active,0,force);
  }
  static void restore(Context c) {
    synchronized(LubaNoteRemoteAlarm692O.class) {try {reconcile(c,0);} catch(Exception ignored) {}}
  }
  static boolean dismissManaged(Context c,int id) {
    synchronized(LubaNoteRemoteAlarm692O.class) {
      try {
        // A stale dismissal of a deliberately demoted/removed item must not re-post it.
        if(id!=SUMMARY && !read(c).containsKey(id)) return false;
        reconcile(c,id);
        return true;
      } catch(Exception ignored) {return true;}
    }
  }
  public static void remove(Context c,int id,boolean onlyLocal) {
    synchronized(LubaNoteRemoteAlarm692O.class) {
      try {
        // Read raw ledger because native cancellation may already have removed the sticky flag.
        JSONArray raw=new JSONArray(prefs(c).getString(ROWS,"[]"));
        LinkedHashMap<Integer,JSONObject> rows=new LinkedHashMap<>();
        boolean found=false;
        for(int i=0;i<raw.length();i++) {
          JSONObject r=raw.getJSONObject(i);
          int key=r.optInt("id");
          if(key==id && (!onlyLocal || "local".equals(r.optString("route")))) {found=true;continue;}
          if(key>0 && LubaNoteStickyPlugin.jeAktivni(c,key)) rows.put(key,r);
        }
        // A legacy delivery may still exist only in the native ledger.
        // Reconcile after its sticky flag was cleared even if not yet adopted.
        if(!found) {
          if(!LubaNoteStickyPlugin.jeAktivni(c,id)) reconcile(c,0);
          return;
        }
        if(!save(c,rows)) return;
        c.getSharedPreferences("lubanote_sticky_notifications_683au",Context.MODE_PRIVATE)
          .edit().remove("n_"+id).commit();
        titles.remove(id);
        NotificationManager nm=manager(c);
        if(nm!=null) nm.cancel(id);
        reconcile(c,0);
      } catch(Exception ignored) {}
    }
  }
  public static void clearDelivered(Context c) {
    synchronized(LubaNoteRemoteAlarm692O.class) {
      try {
        LinkedHashMap<Integer,JSONObject> rows=read(c);
        if(!save(c,new LinkedHashMap<>())) return;
        SharedPreferences.Editor e=c.getSharedPreferences("lubanote_sticky_notifications_683au",Context.MODE_PRIVATE).edit();
        for(int id:rows.keySet()) e.remove("n_"+id);
        e.commit(); titles.clear();
        NotificationManager nm=manager(c);
        if(nm!=null) {for(int id:rows.keySet()) nm.cancel(id); nm.cancel(SUMMARY);}
      } catch(Exception ignored) {}
    }
  }
  public static void augmentDelivered(Context c,JSONArray result) {
    synchronized(LubaNoteRemoteAlarm692O.class) {
      try {
        LinkedHashMap<Integer,JSONObject> rows=read(c);
        for(JSONObject row:rows.values()) {
          // Native remote occurrences keep their existing exact-resolution route.
          if(!"local".equals(row.optString("route"))) continue;
          int id=row.getInt("id");
          JSONObject dest=null;
          for(int i=0;i<result.length();i++) {
            JSONObject item=result.optJSONObject(i);
            if(item!=null && item.optInt("id")==id && item.isNull("tag")) {dest=item;break;}
          }
          if(dest==null) {dest=new JSONObject().put("id",id);result.put(dest);}
          JSONObject extra=row.optJSONObject("extra");
          if(extra!=null) {dest.put("extra",extra);if(!dest.has("data")) dest.put("data",extra);}
        }
      } catch(Exception ignored) {}
    }
  }
  // Read-only: never migrate, restore or post notifications from diagnostics.
  static String diagnosticReport(Context c) {
    synchronized(LubaNoteRemoteAlarm692O.class) {
      StringBuilder out=new StringBuilder("DELIVERED QUEUE / 699D-CW7\n");
      try {
        NotificationManager nm=manager(c);
        if(nm==null || Build.VERSION.SDK_INT<26) return out.append("queueUnavailable\n").toString();
        LinkedHashMap<Integer,JSONObject> rows=read(c);
        Set<Integer> recoverable=new HashSet<>();
        for(JSONObject row:LubaNoteRemoteAlarm692O.recoverDelivered699DCW(c))
          if(!rows.containsKey(row.optInt("id"))) recoverable.add(row.optInt("id"));
        StatusBarNotification[] active=nm.getActiveNotifications();
        List<Integer> wanted=visible(rows,active);
        Set<Integer> shown=new HashSet<>();
        int duplicates=0,untracked=0,summaryTotal=-1,summaryHidden=-1,summaryNumber=-1,ungrouped=0;
        boolean groupedSummary=false;
        Set<Integer> rawSeen=new HashSet<>();
        JSONArray raw=new JSONArray(prefs(c).getString(ROWS,"[]"));
        for(int i=0;i<raw.length();i++) {
          int id=raw.getJSONObject(i).optInt("id");
          if(rows.containsKey(id) && !rawSeen.add(id)) duplicates++;
        }
        for(StatusBarNotification sbn:active) {
          int id=sbn.getId();
          if(id==SUMMARY && sbn.getTag()==null) {
            summaryTotal=sbn.getNotification().extras.getInt(SUMMARY_TOTAL,-1);
            summaryNumber=sbn.getNotification().number;
            summaryHidden=sbn.getNotification().extras.getInt(SUMMARY_HIDDEN,-1);
            groupedSummary=GROUP.equals(sbn.getNotification().getGroup()) &&
              (sbn.getNotification().flags & Notification.FLAG_GROUP_SUMMARY)!=0;
          } else if(reminder(sbn.getNotification())) {
            if(rows.containsKey(id)) {
              if(!shown.add(id)) duplicates++;
              if(!GROUP.equals(sbn.getNotification().getGroup())) ungrouped++;
            } else untracked++;
          }
        }
        int missing=0,unexpected=0;
        for(int id:wanted) if(!shown.contains(id)) missing++;
        for(int id:shown) if(!wanted.contains(id)) unexpected++;
        Map<Integer,String> groups=new LinkedHashMap<>();
        Map<Integer,Long> times=new HashMap<>();
        for(JSONObject row:rows.values()) {
          groups.put(row.optInt("id"),recurringGroup(row));
          times.put(row.optInt("id"),row.optLong("at"));
        }
        out.append("queueRecurringSupersededPending=")
          .append(LubaNoteNotificationPolicy699DCW.superseded(groups,times,0).size()).append("\n")
          .append("queueTotal=").append(rows.size()).append("\n")
          .append("queueVisible=").append(shown.size()).append("\n")
          .append("queueExpectedVisible=").append(wanted.size()).append("\n")
          .append("queueHidden=").append(rows.size()-shown.size()).append("\n")
          .append("queueMissingExpected=").append(missing).append("\n")
          .append("queueUnexpectedVisible=").append(unexpected).append("\n")
          .append("queueDuplicates=").append(duplicates).append("\n")
          .append("queueRecoverableLegacy=").append(recoverable.size()).append("\n")
          .append("queueUntrackedVisible=").append(untracked).append("\n")
          .append("queueSummaryTotal=").append(summaryTotal).append("\n")
          .append("queueSummaryHidden=").append(summaryHidden).append("\n")
          .append("queueSummaryNumber=").append(summaryNumber).append("\n")
          .append("queueVisibleCapacity=").append(LubaNoteNotificationPolicy699DCW.capacity(other(rows,active))).append("\n")
          .append("queueGroupSummary=").append(groupedSummary).append("\n")
          .append("queueUngroupedVisible=").append(ungrouped).append("\n");
      } catch(Exception ignored) {out.append("queueReadUnavailable\n");}
      return out.toString();
    }
  }

  // Explicit user acknowledgement of delivered notifications only.
  // Never call AlarmManager, change notes, or alter a future recurrence.
  static int discardSelected699DCW4(Context c,Map<Integer,Long> selected) {
    synchronized(LubaNoteRemoteAlarm692O.class) {
      try {
        NotificationManager nm=manager(c);
        if(nm==null) return -1;
        LinkedHashMap<Integer,JSONObject> rows=read(c);
        Map<Integer,Long> current=new LinkedHashMap<>();
        for(JSONObject row:rows.values()) current.put(row.getInt("id"),row.optLong("at"));
        List<Integer> ids=LubaNoteNotificationPolicy699DCW.selectedOccurrences(current,selected);
        if(ids.isEmpty()) return 0;
        // The sticky registration is also the legacy recovery fence. Remove it
        // before any system notification is cancelled, including stale swipes.
        SharedPreferences.Editor sticky=c.getSharedPreferences(
          "lubanote_sticky_notifications_683au",Context.MODE_PRIVATE).edit();
        for(int id:ids) sticky.remove("n_"+id);
        if(!sticky.commit()) return -1;
        for(int id:ids) {rows.remove(id);titles.remove(id);nm.cancel(id);}
        // read() filters retired IDs even if persisting the compacted list fails.
        save(c,rows);
        try {reconcile(c,0);} catch(Exception ignored) {}
        return ids.size();
      } catch(Exception ignored) {return -1;}
    }
  }

  static List<JSONObject> snapshot(Context c) {
    synchronized(LubaNoteRemoteAlarm692O.class) {
      List<JSONObject> out=new ArrayList<>();
      try {
        for(JSONObject row:read(c).values()) {
          JSONObject copy=new JSONObject(row.toString());
          copy.put("displayTitle",title(c,row)); out.add(copy);
        }
      } catch(Exception ignored) {}
      return out;
    }
  }
}

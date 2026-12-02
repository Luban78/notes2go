#!/usr/bin/env python3
"""699D-CW: exact-source hooks for Capacitor Local Notifications 6.1.3.

Called by the existing 683AU build step on both pristine and cached modules.
Original first-delivery notify remains the fallback if the app bridge is unavailable.
"""
from pathlib import Path
import json

root = Path(__file__).resolve().parent.parent
lock = json.loads((root / "package-lock.json").read_text(encoding="utf-8"))
if lock["packages"]["node_modules/@capacitor/local-notifications"]["version"] != "6.1.3":
    raise SystemExit("699DCW: unexpected Capacitor version")
folder = root / "node_modules/@capacitor/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications"

def patch(name, replacements):
    path = folder / name
    source = path.read_text(encoding="utf-8")
    for old, new in replacements:
        if new in source:
            if source.count(new) != 1:
                raise SystemExit(f"699DCW: duplicate hook in {name}")
            continue
        if source.count(old) != 1:
            raise SystemExit(f"699DCW: changed source in {name}: {old[:90]}")
        source = source.replace(old, new, 1)
    path.write_text(source, encoding="utf-8")

patch("LocalNotificationManager.java", [
    ("notificationManager.notify(localNotification.getId(), buildNotification);",
     """if (!LubaNoteQueueBridge699DCW.post(context, localNotification.getId(), buildNotification, localNotification.getSource())) {
                notificationManager.notify(localNotification.getId(), buildNotification);
            }"""),
    ("private void dismissVisibleNotification(int notificationId) {",
     """private void dismissVisibleNotification(int notificationId) {
        LubaNoteQueueBridge699DCW.remove(context, notificationId, true);"""),
])
patch("TimedNotificationPublisher.java", [
    ("notificationManager.notify(id, notification);",
     """if (!LubaNoteQueueBridge699DCW.post(context, id, notification,
                notificationJson == null ? null : notificationJson.toString())) {
            notificationManager.notify(id, notification);
        }"""),
])
patch("LocalNotificationsPlugin.java", [
    ('result.put("notifications", notifications);',
     '''LubaNoteQueueBridge699DCW.augment(getContext(), notifications);
        result.put("notifications", notifications);'''),
    ("notificationManager.cancel(id);",
     """LubaNoteQueueBridge699DCW.remove(getContext(), id, false);
                        notificationManager.cancel(id);"""),
    ("notificationManager.cancelAll();",
     """LubaNoteQueueBridge699DCW.clear(getContext());
        notificationManager.cancelAll();"""),
])
(folder / "LubaNoteQueueBridge699DCW.java").write_text("package com.capacitorjs.plugins.localnotifications;\n\nimport android.app.Notification;\nimport android.content.Context;\nimport org.json.JSONArray;\n\n/** The library module cannot import application classes; call the app via a narrow bridge. */\nfinal class LubaNoteQueueBridge699DCW {\n    private static Class<?> app() throws ClassNotFoundException {\n        return Class.forName(\"cz.luban.notes2go.LubaNoteNotificationQueue699DCW\");\n    }\n    static boolean post(Context c,int id,Notification n,String source) {\n        try {\n            return Boolean.TRUE.equals(app().getMethod(\"postLocal\",Context.class,int.class,\n                Notification.class,String.class).invoke(null,c,id,n,source));\n        } catch(Exception e) {return false;}\n    }\n    static void remove(Context c,int id,boolean onlyLocal) {\n        try {app().getMethod(\"remove\",Context.class,int.class,boolean.class).invoke(null,c,id,onlyLocal);}\n        catch(Exception ignored) {}\n    }\n    static void clear(Context c) {\n        try {app().getMethod(\"clearDelivered\",Context.class).invoke(null,c);}\n        catch(Exception ignored) {}\n    }\n    static void augment(Context c,JSONArray result) {\n        try {app().getMethod(\"augmentDelivered\",Context.class,JSONArray.class).invoke(null,c,result);}\n        catch(Exception ignored) {}\n    }\n}\n", encoding="utf-8")
print("699DCW: both native delivery routes and delivered-list hooks present")

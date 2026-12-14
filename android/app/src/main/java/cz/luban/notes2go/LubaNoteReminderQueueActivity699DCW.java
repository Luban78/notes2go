package cz.luban.notes2go;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/** Compatibility trampoline for a summary PendingIntent from CW/CW2. */
public final class LubaNoteReminderQueueActivity699DCW extends Activity {
  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    startActivity(new Intent(this,MainActivity.class)
      .setAction("cz.luban.notes2go.OPEN_DELIVERED_QUEUE_699DCW3")
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));
    finish();
  }
}

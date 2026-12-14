package cz.luban.notes2go;

import android.app.Activity;
import android.os.Bundle;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONObject;
import java.text.DateFormat;
import java.util.Date;
import java.util.List;

/** Internal, user-opened list of all delivered reminders, including hidden ones. */
public final class LubaNoteReminderQueueActivity699DCW extends Activity {
  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    setTitle("Nevyřízené připomínky");
    LubaNoteNotificationQueue699DCW.restore(this);
    LinearLayout list=new LinearLayout(this);
    list.setOrientation(LinearLayout.VERTICAL);
    int pad=(int)(16*getResources().getDisplayMetrics().density);
    list.setPadding(pad,pad,pad,pad);
    TextView title=new TextView(this);
    title.setTextSize(21);
    List<JSONObject> rows=LubaNoteNotificationQueue699DCW.snapshot(this);
    title.setText("Nevyřízené připomínky: "+rows.size());
    list.addView(title);
    for(int i=rows.size()-1;i>=0;i--) {
      final JSONObject row=rows.get(i);
      Button button=new Button(this);
      button.setAllCaps(false);
      button.setText(row.optString("displayTitle")+"\n"+
        DateFormat.getDateTimeInstance().format(new Date(row.optLong("at"))));
      button.setOnClickListener(v->{
        try {startActivity(LubaNoteNotificationQueue699DCW.openIntent(this,row));finish();}
        catch(Exception ignored) {}
      });
      list.addView(button);
    }
    if(rows.isEmpty()) {
      TextView empty=new TextView(this);empty.setText("Žádné nevyřízené připomínky.");
      list.addView(empty);
    }
    Button close=new Button(this);close.setText("Zavřít");
    close.setOnClickListener(v->finish());list.addView(close);
    ScrollView scroll=new ScrollView(this);scroll.addView(list);setContentView(scroll);
  }
}

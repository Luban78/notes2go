package cz.luban.notes2go;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LubaNoteGoogleBrowserGC3")
public class LubaNoteGoogleBrowserGC3 extends Plugin {
  @PluginMethod
  public void open(PluginCall call) {
    String value = call.getString("url", "");
    Uri uri = Uri.parse(value);
    if (!"https".equals(uri.getScheme()) ||
        !"accounts.google.com".equals(uri.getAuthority()) ||
        !"/o/oauth2/v2/auth".equals(uri.getPath()) ||
        !"https://api.lubanote.com/functions/v1/lubanote-google-calendar".equals(uri.getQueryParameter("redirect_uri"))) {
      call.reject("INVALID_GOOGLE_URL");
      return;
    }
    getActivity().runOnUiThread(() -> {
      try {
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        getActivity().startActivity(intent);
        call.resolve();
      } catch (Exception e) {
        call.reject("BROWSER_UNAVAILABLE");
      }
    });
  }
}

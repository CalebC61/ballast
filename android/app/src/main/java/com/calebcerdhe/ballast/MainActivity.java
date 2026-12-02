package com.calebcerdhe.ballast;

import android.graphics.Color;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private int top;
    private int right;
    private int bottom;
    private int left;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HealthConnectPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge == null || bridge.getWebView() == null) return;
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        WebView webView = bridge.getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(webView, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float density = view.getResources().getDisplayMetrics().density;
            top = Math.round(bars.top / density);
            right = Math.round(bars.right / density);
            bottom = Math.round(bars.bottom / density);
            left = Math.round(bars.left / density);
            publishInsets();
            return windowInsets;
        });
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView view) {
                publishInsets();
            }
        });
        ViewCompat.requestApplyInsets(webView);
    }

    /** Android 15+ does not fill env(safe-area-inset-*), so the page reads these variables instead. */
    private void publishInsets() {
        WebView webView = bridge.getWebView();
        String js = "document.documentElement.style.setProperty('--safe-area-inset-top','" + top + "px');"
            + "document.documentElement.style.setProperty('--safe-area-inset-right','" + right + "px');"
            + "document.documentElement.style.setProperty('--safe-area-inset-bottom','" + bottom + "px');"
            + "document.documentElement.style.setProperty('--safe-area-inset-left','" + left + "px');";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}

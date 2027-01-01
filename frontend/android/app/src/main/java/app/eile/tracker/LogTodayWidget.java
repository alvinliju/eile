package app.eile.tracker;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

public class LogTodayWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        Intent openToday = new Intent(Intent.ACTION_VIEW, Uri.parse("app.eile.tracker://widget/log-today"))
            .setClass(context, MainActivity.class);
        PendingIntent tap = PendingIntent.getActivity(context, 0, openToday, PendingIntent.FLAG_IMMUTABLE);

        RemoteViews widget = new RemoteViews(context.getPackageName(), R.layout.log_today_widget);
        widget.setOnClickPendingIntent(R.id.log_today_button, tap);
        manager.updateAppWidget(widgetIds, widget);
    }
}

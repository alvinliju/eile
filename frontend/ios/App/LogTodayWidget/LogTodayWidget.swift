import SwiftUI
import WidgetKit

private struct LogTodayEntry: TimelineEntry {
    let date: Date
}

private struct LogTodayProvider: TimelineProvider {
    func placeholder(in context: Context) -> LogTodayEntry {
        LogTodayEntry(date: .now)
    }

    func getSnapshot(in context: Context, completion: @escaping (LogTodayEntry) -> Void) {
        completion(placeholder(in: context))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LogTodayEntry>) -> Void) {
        // The app resolves today's date when opened, so the widget can stay static.
        completion(Timeline(entries: [placeholder(in: context)], policy: .never))
    }
}

private struct LogTodayView: View {
    private let background = LinearGradient(
        colors: [Color(red: 1, green: 0.96, blue: 0.97), Color(red: 0.96, green: 0.78, blue: 0.84)],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    var body: some View {
        widgetContent.widgetURL(URL(string: "app.eile.tracker://widget/log-today"))
    }

    @ViewBuilder
    private var widgetContent: some View {
        if #available(iOS 17.0, *) {
            action.containerBackground(for: .widget) { background }
        } else {
            action.padding(12).background(background)
        }
    }

    private var action: some View {
        VStack(spacing: 8) {
            Image(systemName: "calendar")
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 40, height: 40)
                .background(Color(red: 0.62, green: 0.20, blue: 0.33), in: Circle())
                .accessibilityHidden(true)

            Text("Log today")
                .font(.headline)
                .multilineTextAlignment(.center)
                .foregroundStyle(Color(red: 0.26, green: 0.14, blue: 0.20))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

@main
struct LogTodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "LogTodayWidget", provider: LogTodayProvider()) { _ in
            LogTodayView()
        }
        .configurationDisplayName("Log today")
        .description("Open today's check-in in Eile.")
        .supportedFamilies([.systemSmall])
    }
}

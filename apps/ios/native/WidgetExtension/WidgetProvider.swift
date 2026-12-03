import Foundation
import WidgetKit

struct LittleWidgetEntry: TimelineEntry {
    let date: Date
    let summary: WidgetSummaryPayload?
    let isSignedIn: Bool
    let isPlaceholder: Bool

    static let placeholder = LittleWidgetEntry(
        date: Date(),
        summary: .placeholder,
        isSignedIn: true,
        isPlaceholder: true
    )

    static let signedOut = LittleWidgetEntry(
        date: Date(),
        summary: nil,
        isSignedIn: false,
        isPlaceholder: false
    )
}

struct LittleWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> LittleWidgetEntry {
        .placeholder
    }

    func getSnapshot(in context: Context, completion: @escaping (LittleWidgetEntry) -> Void) {
        if context.isPreview {
            completion(.placeholder)
            return
        }
        if let cached = decodeCachedSummary() {
            completion(LittleWidgetEntry(
                date: Date(),
                summary: cached.projected(to: Date()),
                isSignedIn: true,
                isPlaceholder: false
            ))
            return
        }
        let hasSession = SharedWidgetStore.loadSession() != nil
        completion(hasSession ? .placeholder : .signedOut)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LittleWidgetEntry>) -> Void) {
        let now = Date()
        guard let session = SharedWidgetStore.loadSession() else {
            let nextCheck = now.addingTimeInterval(30 * 60)
            completion(Timeline(entries: [.signedOut], policy: .after(nextCheck)))
            return
        }

        Task {
            let fetched = await fetchRemoteSummary(session: session)
            switch fetched {
            case .unauthorized:
                SharedWidgetStore.clearSession()
                let nextCheck = now.addingTimeInterval(30 * 60)
                completion(Timeline(entries: [.signedOut], policy: .after(nextCheck)))

            case .success(let summary):
                let timeline = buildTimeline(from: summary, now: now)
                completion(timeline)

            case .failed:
                if let cached = decodeCachedSummary() {
                    let timeline = buildTimeline(from: cached, now: now)
                    completion(timeline)
                } else {
                    let retry = now.addingTimeInterval(15 * 60)
                    let entry = LittleWidgetEntry(date: now, summary: nil, isSignedIn: true, isPlaceholder: false)
                    completion(Timeline(entries: [entry], policy: .after(retry)))
                }
            }
        }
    }

    private enum FetchOutcome {
        case success(WidgetSummaryPayload)
        case unauthorized
        case failed
    }

    private func decodeCachedSummary() -> WidgetSummaryPayload? {
        guard let data = SharedWidgetStore.loadSnapshotData() else { return nil }
        return try? JSONDecoder().decode(WidgetSummaryPayload.self, from: data)
    }

    private func fetchRemoteSummary(session: StoredNativeSession) async -> FetchOutcome {
        let tz = TimeZone.current.identifier
        var components = URLComponents(string: "\(session.apiBaseUrl)/api/widget/summary")
        components?.queryItems = [URLQueryItem(name: "tz", value: tz)]
        guard let url = components?.url else { return .failed }

        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.timeoutInterval = 10
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(session.token)", forHTTPHeaderField: "Authorization")

        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse else { return .failed }
            if http.statusCode == 401 {
                return .unauthorized
            }
            guard (200..<300).contains(http.statusCode) else { return .failed }
            let summary = try JSONDecoder().decode(WidgetSummaryPayload.self, from: data)
            SharedWidgetStore.saveSnapshotData(data)
            return .success(summary)
        } catch {
            return .failed
        }
    }

    private func buildTimeline(from summary: WidgetSummaryPayload, now: Date) -> Timeline<LittleWidgetEntry> {
        let tz = TimeZone(identifier: summary.timeZone) ?? .current
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = tz
        let startOfDay = calendar.startOfDay(for: now)

        var candidateDates: [Date] = [now]
        for step in 1...3 {
            candidateDates.append(now.addingTimeInterval(TimeInterval(step * 15 * 60)))
        }

        let horizon = now.addingTimeInterval(60 * 60)
        for block in summary.day.blocks where block.role != "anchor" && block.state != "ghost" {
            for minute in [block.startMin, block.endMin] {
                let boundary = startOfDay.addingTimeInterval(TimeInterval(minute * 60))
                if boundary > now && boundary <= horizon {
                    candidateDates.append(boundary)
                }
            }
        }

        let sortedDates = Array(Set(candidateDates.map { Int($0.timeIntervalSince1970) }))
            .sorted()
            .prefix(6)
            .map { Date(timeIntervalSince1970: TimeInterval($0)) }

        let entries = sortedDates.map { entryDate in
            LittleWidgetEntry(
                date: entryDate,
                summary: summary.projected(to: entryDate),
                isSignedIn: true,
                isPlaceholder: false
            )
        }
        let refreshDate = now.addingTimeInterval(20 * 60)
        return Timeline(entries: entries, policy: .after(refreshDate))
    }
}

// The side of a general coach on the locked screen: blue, with a pale band, and the next stop on a yellow station board.
// It only draws what the app sent (Shared/Shown.swift). When that gets old, it says less, and that it goes by the timetable.
import ActivityKit
import SwiftUI
import WidgetKit

@main struct LiveWidgets: WidgetBundle {
  var body: some Widget {
    RideWidget()
    TrackWidget()
  }
}

// MARK: Look

extension Color {
  fileprivate init(hex: UInt32) {
    self.init(
      red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255,
      blue: Double(hex & 255) / 255)
  }
  fileprivate static let rail = Color(hex: 0xffc81f)
  fileprivate static let ink = Color(hex: 0x131c33)
  fileprivate static let pale = Color(hex: 0xa9cdf0)
}

extension Font {
  /// Station names: narrow and heavy, as on the boards in the app.
  fileprivate static func board(_ size: CGFloat) -> Font { .custom("AnekLatin-Board", size: size) }
  fileprivate static func words(_ size: CGFloat) -> Font { .custom("AnekLatin-Text", size: size) }
}

private func coach(_ scheme: ColorScheme, _ dim: Bool) -> Color {
  Color(hex: dim ? 0x080d1a : scheme == .dark ? 0x1a3576 : 0x1d3f8f)
}

/// The coach. At night its blue is deeper, and on a screen that is only dimly on nothing large is bright.
private struct Coach<Band: View, Side: View>: View {
  @Environment(\.colorScheme) private var scheme
  @Environment(\.isLuminanceReduced) private var dim
  @ViewBuilder var band: Band
  @ViewBuilder var side: Side

  var body: some View {
    VStack(spacing: 0) {
      HStack(spacing: 6) { band }
        .font(.words(15)).lineLimit(1)
        .foregroundStyle(dim ? Color.pale : .ink)
        .padding(.horizontal, 16).padding(.top, 5).padding(.bottom, 3)
        .background(dim ? Color(hex: 0x16223f) : scheme == .dark ? Color(hex: 0x7fa9d6) : .pale)
      VStack(alignment: .leading, spacing: 0) { side }
        .foregroundStyle(.white)
        .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 10)
    }
    .background(coach(scheme, dim))
    .dynamicTypeSize(...DynamicTypeSize.xLarge)
  }
}

/// A station board. The name gives way before the time does.
private struct Board<End: View>: View {
  @Environment(\.isLuminanceReduced) private var dim
  let name: String
  var size: CGFloat = 33
  @ViewBuilder var end: End

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Text(name).font(.board(size)).lineLimit(1).minimumScaleFactor(0.55)
        .fixedSize(horizontal: false, vertical: true)  // or it shrinks for the height too
        .frame(maxWidth: .infinity, alignment: .leading)
      end.font(.board(size - 5)).monospacedDigit().lineLimit(1).layoutPriority(1)
    }
    .foregroundStyle(dim ? Color.rail : .black)
    .padding(.horizontal, 11).padding(.top, 2).padding(.bottom, 4)
    .background {
      RoundedRectangle(cornerRadius: 5).fill(dim ? Color.black : .rail)
      RoundedRectangle(cornerRadius: 3).strokeBorder(dim ? Color.rail : .black, lineWidth: 1)
        .padding(2)
    }
  }
}

/// The way from where you got on to where you get off. It fills by itself; the stops in between are the gaps in it.
private struct Way: View {
  @Environment(\.colorScheme) private var scheme
  @Environment(\.isLuminanceReduced) private var dim
  let state: RideNow
  let island: Bool

  var body: some View {
    let line = state.began...max(state.arrives, state.began + 60)
    HStack(spacing: 5) {
      ProgressView(timerInterval: line, countsDown: false, label: {}, currentValueLabel: {})
        .progressViewStyle(.linear).tint(dim ? Color.rail.opacity(0.7) : .rail)
        // iOS draws it four times as thick for the largest texts, whatever the limit on this card says
        .frame(height: 4).clipShape(.capsule).scaleEffect(y: 1.6)
        .overlay {
          GeometryReader { all in
            ForEach(state.marks, id: \.self) { mark in
              Rectangle().fill(island ? .black : coach(scheme, dim))
                .frame(width: 2.5, height: all.size.height * 2)
                .position(x: all.size.width * mark, y: all.size.height / 2)
            }
          }
        }
      RoundedRectangle(cornerRadius: 1.5).fill(state.phase == .there ? Color.rail : .clear)
        .strokeBorder(Color.rail, lineWidth: 2).frame(width: 11, height: 11)
    }
    .accessibilityHidden(true)
  }
}

// MARK: The train

extension RideNow {
  /// What it rests on: today's delay when GPS has seen it. Before it leaves there is nothing to say yet.
  fileprivate func word(_ old: Bool) -> String? {
    if old || !sure && phase != .waits { return "By the timetable" }
    guard sure else { return nil }
    let far = abs(late)
    let time = far < 60 ? "\(far) min" : "\(far / 60) h\(far % 60 > 0 ? " \(far % 60) min" : "")"
    return far <= 2 ? "On time" : late > 0 ? "\(time) late" : "\(time) early"
  }
  fileprivate var goal: Bool { left == 1 }
  /// Beside the camera there is little room.
  fileprivate func short(_ old: Bool) -> String {
    if old { return "Your stop" }
    return switch phase {
    case .waits: "Leaves \(leaves.clock)"
    case .rides: goal ? "Yours is next" : "Next stop"
    case .there: "Your stop"
    case .past: "Past your stop"
    }
  }
}

struct RideWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: RideActivity.self) { context in
      RideCard(train: context.attributes, state: context.state, old: context.isStale)
        .activityBackgroundTint(Color(hex: 0x1d3f8f)).activitySystemActionForegroundColor(.white)
        .widgetURL(URL(string: "kinara://open/riding"))
    } dynamicIsland: { context in
      let state = context.state
      let old = context.isStale
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Text(state.short(old)).font(.board(18)).foregroundStyle(.white).padding(.leading, 6)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text(state.word(old) ?? context.attributes.no)
            .font(.words(16)).foregroundStyle(Color.pale).padding(.trailing, 6)
        }
        DynamicIslandExpandedRegion(.bottom) {
          RideSide(state: state, old: old, island: true).padding(.horizontal, 6)
            .dynamicTypeSize(...DynamicTypeSize.large)
        }
      } compactLeading: {
        Image(systemName: "tram.fill").foregroundStyle(Color.rail)
      } compactTrailing: {
        RideShort(state: state, old: old).font(.board(17)).minimumScaleFactor(0.6).lineLimit(1)
          .foregroundStyle(Color.rail)
      } minimal: {
        if !old, state.phase == .rides {
          Text("\(state.left)").font(.board(18)).foregroundStyle(Color.rail)
        } else {
          Image(systemName: "tram.fill").foregroundStyle(Color.rail)
        }
      }
      .keylineTint(.rail)
      .widgetURL(URL(string: "kinara://open/riding"))
    }
  }
}

/// Beside the camera: how many stops, or a time.
private struct RideShort: View {
  let state: RideNow
  let old: Bool
  var body: some View {
    if old {
      Text(state.arrives.clock)
    } else {
      switch state.phase {
      case .waits: Text(state.leaves.clock)
      case .rides where state.goal: Text("Next")
      case .rides:
        // With something else in the island there is only room for the number.
        ViewThatFits(in: .horizontal) {
          Text("\(state.left) stops").fixedSize()
          Text("\(state.left)").fixedSize().accessibilityLabel("\(state.left) stops")
        }
      case .there: Text("Here")
      case .past: Text("Past")
      }
    }
  }
}

private struct RideCard: View {
  let train: RideActivity
  let state: RideNow
  let old: Bool

  var body: some View {
    Coach {
      Image(systemName: "tram.fill").font(.system(size: 12))
      Text(train.no)
      Text(train.name).opacity(0.75)
      Spacer(minLength: 4)
      if let word = state.word(old) { Text(word).layoutPriority(1) }
    } side: {
      RideSide(state: state, old: old)
    }
  }
}

private struct RideSide: View {
  let state: RideNow
  let old: Bool
  var island = false

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if !island { head.padding(.bottom, 2) }
      board.padding(.bottom, 8)
      Way(state: state, island: island).padding(.bottom, 5)
      foot
    }
  }

  @ViewBuilder private var head: some View {
    if old {
      line("Your stop", state.seen.map { "GPS last saw it \($0.clock)" } ?? "")
    } else {
      switch state.phase {
      case .waits:
        if state.late > 0 {
          line("Leaves here", "\(state.late) min past its time")
        } else {
          // Minutes that count by themselves, so that nobody has to wake the app for them.
          let wait = Text(
            .currentDate,
            format: .offset(
              to: state.leaves, allowedFields: [.hour, .minute], maxFieldCount: 2, sign: .never))
          Text("Leaves in \(wait)").font(.words(17)).lineLimit(1)
        }
      case .rides:
        if state.goal {
          Text("Your stop is next").font(.board(21)).lineLimit(1)
        } else {
          line(state.at.map { "At \($0). Next stop" } ?? "Next stop", "")
        }
      case .there:
        Text(state.sure ? "This is your stop" : "It should be at your stop").font(.board(21))
      case .past: line("Past \(state.to). Next stop", "")
      }
    }
  }

  @ViewBuilder private var board: some View {
    if old {
      Board(name: state.to) { Text(state.arrives.clock) }
    } else {
      switch state.phase {
      case .waits: Board(name: state.from) { Text(state.leaves.clock) }
      case .rides, .past: Board(name: state.next) { Text(state.nextAt.clock) }
      case .there: Board(name: state.to) { Text(state.arrives.clock) }
      }
    }
  }

  @ViewBuilder private var foot: some View {
    if old {
      line("Open Safar to follow the train", "")
    } else {
      switch state.phase {
      case .waits: line("To \(state.to)", state.arrives.clock)
      case .rides where state.goal: line("Get your things together", "")
      case .rides: line("\(state.left) stops to \(state.to)", state.arrives.clock)
      case .there: line("Get off here", "")
      case .past: line("Get off at the next stop and go back", "")
      }
    }
  }

  private func line(_ a: String, _ b: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Text(a).minimumScaleFactor(0.75).frame(maxWidth: .infinity, alignment: .leading)
      if !b.isEmpty { Text(b).monospacedDigit().layoutPriority(1) }
    }
    .font(.words(17)).lineLimit(1)
  }
}

// MARK: The recording

extension TrackActivity {
  private static let kinds = [
    "walk": ("Walk", "figure.walk"), "run": ("Run", "figure.run"), "ride": ("Ride", "bicycle"),
    "paddle": ("Paddle", "sailboat.fill"), "travel": ("Travel", "tram.fill"),
  ]
  fileprivate var word: String { Self.kinds[kind]?.0 ?? "Recording" }
  fileprivate var icon: String { Self.kinds[kind]?.1 ?? "figure.walk" }
}

extension TrackNow {
  fileprivate var way: String { String(format: km < 100 ? "%.1f" : "%.0f", km) }
  fileprivate var time: String {
    minutes < 60 ? "\(minutes) min" : "\(minutes / 60) h \(minutes % 60) min"
  }
}

struct TrackWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: TrackActivity.self) { context in
      TrackCard(track: context.attributes, state: context.state, old: context.isStale)
        .activityBackgroundTint(Color(hex: 0x1d3f8f)).activitySystemActionForegroundColor(.white)
        .widgetURL(URL(string: "kinara://open/record"))
    } dynamicIsland: { context in
      let state = context.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label(context.attributes.word, systemImage: context.attributes.icon)
            .font(.words(16)).foregroundStyle(Color.pale).padding(.leading, 6)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text(state.paused ? "Paused" : "Recording").font(.words(16)).foregroundStyle(Color.pale)
            .padding(.trailing, 6)
        }
        DynamicIslandExpandedRegion(.bottom) {
          TrackSide(track: context.attributes, state: state, old: context.isStale)
            .padding(.horizontal, 6)
        }
      } compactLeading: {
        Image(systemName: context.attributes.icon).foregroundStyle(Color.pale)
      } compactTrailing: {
        Text(state.paused ? "Paused" : "\(state.way) km").font(.board(17)).minimumScaleFactor(0.6)
          .lineLimit(1).foregroundStyle(Color.pale)
      } minimal: {
        Image(systemName: context.attributes.icon).foregroundStyle(Color.pale)
      }
      .widgetURL(URL(string: "kinara://open/record"))
    }
  }
}

private struct TrackCard: View {
  let track: TrackActivity
  let state: TrackNow
  let old: Bool
  var body: some View {
    Coach {
      Image(systemName: track.icon).font(.system(size: 12, weight: .semibold))
      Text(track.word)
      Spacer(minLength: 4)
      Text(old ? "Not heard from Safar" : state.paused ? "Paused" : "Recording")
    } side: {
      TrackSide(track: track, state: state, old: old)
    }
  }
}

private struct TrackSide: View {
  let track: TrackActivity
  let state: TrackNow
  let old: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 24) {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
          Text(state.way).font(.board(44))
          Text("km").font(.words(18))
        }
        small(state.time, "moving").frame(maxWidth: .infinity, alignment: .leading)
        small(track.started.clock, "started")
      }
      if old { Text("Open Safar to be sure it still records").font(.words(16)) }
    }
  }

  private func small(_ a: String, _ b: String) -> some View {
    VStack(alignment: .leading, spacing: -2) {
      Text(a).font(.board(26))
      Text(b).font(.words(15)).foregroundStyle(Color.pale)
    }
    .monospacedDigit().lineLimit(1)
  }
}

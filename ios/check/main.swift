// Checks the sums behind the locked screen on this Mac, without a phone: sh ios/check/run.sh
// 66313.json holds train 66313 from the app's data, a ride on it with noise and a silence, and a walk. What the page's own code
// (src/trains/onboard.ts, src/record/meter.ts) said to them on 30 December 2026 stands beside each position.
import Foundation

struct Row: Codable {
  let fix: [Double]?
  let ms, km: Double
  let at, next, late: Int
  let eta, arrives: Double?
  let from: String
}
struct Walk: Codable {
  let points: [[Double?]]
  let cut: Double
  let walk, travel: [Double]
}
struct All: Codable {
  let ride: Ride.Plan
  let rows: [Row]
  let walk: Walk
}

var bad = 0
@MainActor func check(_ ok: Bool, _ words: @autoclosure () -> String) {
  if !ok {
    bad += 1
    print("WRONG  \(words())")
  }
}
let file = URL(filePath: CommandLine.arguments[1])
let all = try JSONDecoder().decode(All.self, from: Data(contentsOf: file))
let plan = all.ride
let minute = 60_000.0
let dep = plan.stops[0].dep
let goal = plan.stops[plan.to]
check(plan.good, "the stops are in order")

func fix(_ row: Row) -> Fix? {
  row.fix.map { Fix(t: $0[0], lat: $0[1], lon: $0[2], acc: $0[3], speed: $0[4]) }
}
/// The same minute, or two seconds from it: the page hands over distances rounded to 10 metres.
func near(_ shown: Date, _ ms: Double) -> Bool { (-2000..<minute + 2000).contains(ms - shown.ms) }
func at(_ stop: Int, _ t: Double, acc: Double = 50, speed: Double = 0) -> Fix {
  Fix(t: t, lat: plan.stops[stop].lat!, lon: plan.stops[stop].lon!, acc: acc, speed: speed)
}

// The same as the page, position by position.
var ride = Ride(plan)
var sent = 0
var old: RideNow?
var same = 0
for row in all.rows {
  if let fix = fix(row) { ride.saw(fix) }
  let seen = ride.now(row.ms, after: old)
  if seen != old {
    sent += 1
    print(
      seen.leaves.clock == Date(ms: row.ms).clock || sent % 6 == 1 || seen.phase != old?.phase
        ? "\(Date(ms: row.ms).clock)  \(seen.phase)  next \(seen.next) \(seen.nextAt.clock), \(seen.left) to \(seen.to) \(seen.arrives.clock), \(seen.late) min, \(seen.sure ? "GPS" : "timetable")\n"
        : "", terminator: "")
  }
  old = seen
  let now = ride.now(row.ms)
  let when = Date(ms: row.ms).clock
  // At the stop itself the locked screen is stricter, and after it goes no further by the timetable.
  if row.km > goal.km - 1 || row.ms > goal.arr + 9 * minute { continue }
  same += 1
  check(now.late == row.late, "\(when) late \(now.late), page \(row.late)")
  check(now.next == plan.stops[row.next].name, "\(when) next \(now.next), page \(row.next)")
  check(
    now.at == (row.at < 0 ? nil : plan.stops[row.at].name),
    "\(when) at \(now.at ?? "-"), page \(row.at)")
  check(
    near(now.nextAt, row.eta!),
    "\(when) there \(now.nextAt.clock), page \(Date(ms: row.eta!).clock)")
  check(
    near(now.arrives, row.arrives!),
    "\(when) yours \(now.arrives.clock), page \(Date(ms: row.arrives!).clock)")
  check(
    now.sure == (row.ms >= dep && row.from == "gps"), "\(when) sure \(now.sure), page \(row.from)")
  let part = (row.ms - seen.began.ms) / (seen.arrives.ms - seen.began.ms)
  check(row.ms < dep ? part <= 0 : (-0.01...1.01).contains(part), "\(when) the line is at \(part)")
}
print("\(same) positions compared, \(sent) different things shown")

// Before it leaves, at your stop: the countdown. After its time it is late, not gone.
ride = Ride(plan)
ride.saw(at(0, dep - 20 * minute))
check(ride.now(dep - 20 * minute).phase == .waits && ride.seen == nil, "it waits")
ride.saw(at(0, dep + 5 * minute))
let wait = ride.now(dep + 5 * minute)
check(wait.phase == .waits && wait.late == 5 && wait.sure, "5 min past its time")
check(
  ride.until(ride.now(dep - minute * 20), dep - minute * 20) == dep + minute, "good until it leaves"
)

// Off before its time.
ride = Ride(plan)
ride.saw(at(0, dep - 9 * minute))
ride.saw(at(1, dep - 2 * minute, speed: 15))
check(
  ride.now(dep - 2 * minute).phase == .rides && ride.now(dep - 2 * minute).late < 0, "it left early"
)

// Never a position: the timetable, said as such, and it stays at your stop until it is given up.
ride = Ride(plan)
let blind = ride.now(dep + 30 * minute)
check(!blind.sure && blind.seen == nil && blind.phase == .rides, "by the timetable")
check(
  ride.now(goal.arr + 20 * minute).phase == .there && !ride.now(goal.arr + 20 * minute).sure,
  "should be there")
check(
  !ride.over(goal.arr + 20 * minute) && ride.over(goal.arr + 91 * minute),
  "given up after 90 minutes")

// Yours is next, a rough position beside it says nothing more, a good one does, and then the train takes you on.
ride = Ride(plan)
let arr = goal.arr
ride.saw(at(plan.to - 1, arr - 4 * minute))
check(ride.now(arr - 4 * minute).left == 1, "yours is next")
ride.saw(at(plan.to, arr - minute, acc: 1500))
check(ride.now(arr - minute).phase == .rides, "a rough position is not an arrival")
ride.saw(at(plan.to, arr))
check(ride.now(arr).phase == .there && !ride.over(arr + minute), "there")
var off = ride
off.saw(at(plan.to, arr + 4 * minute))
check(off.over(arr + 4 * minute), "it ends when you stay there")
ride.saw(at(plan.to + 1, arr + 6 * minute))
let past = ride.now(arr + 6 * minute)
check(
  past.phase == .past && past.next == plan.stops[plan.to + 2].name,
  "past it: \(past.phase) \(past.next)")

// Far from the line, for example in a taxi: that is no position of this train.
ride = Ride(plan)
ride.saw(Fix(t: dep + 9 * minute, lat: 10.4, lon: 77, acc: 20, speed: 9))
check(ride.seen == nil, "far from the line")

// The page can choose another stop on the way; what is known of the train stays.
ride = Ride(plan)
ride.saw(at(2, plan.stops[2].dep + 4 * minute))
var other = try JSONSerialization.jsonObject(with: JSONEncoder().encode(plan)) as! [String: Any]
other["to"] = plan.to - 1
ride.take(
  try JSONDecoder().decode(Ride.Plan.self, from: JSONSerialization.data(withJSONObject: other)))
check(
  ride.seen != nil && ride.now(plan.stops[2].dep + 4 * minute).to == plan.stops[plan.to - 1].name,
  "another stop")

// A recording: distance and moving time as on the page.
for (kind, said) in [("walk", all.walk.walk), ("travel", all.walk.travel)] {
  var meter = Meter(kind)
  var cut = false
  for row in all.walk.points {
    let fix = Fix(t: row[0]!, lat: row[1]!, lon: row[2]!, acc: row[3]!, speed: row[5])
    if !cut, fix.t > all.walk.cut {
      meter.cut()
      cut = true
    }
    meter.add(fix)
  }
  print("\(kind): \(meter.km) km, \(meter.secs) s; page \(said)")
  check(
    abs(meter.km - said[0]) < 1e-6 && abs(meter.secs - said[1]) < 1e-3, "\(kind) as on the page")
}
print(bad == 0 ? "All right" : "\(bad) wrong")
exit(bad == 0 ? 0 : 1)

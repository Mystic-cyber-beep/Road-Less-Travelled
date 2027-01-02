// The map on the car's own screen (CarPlay), docs/CAR_SCREEN.md. Put in the app by plugins/withCar.js, and only in a build made with
// EXPO_PUBLIC_CAR=1: no other build has this file. A first step: our map, by day and by night, with their own roads gold, following the car. It
// needs nothing of the phone's own pages, because the car may open the app with the phone locked and never looked at.
import CarPlay
import CoreLocation
import MapLibre
import UIKit
import os

// What the practice run looks for (tools/live-test/car.sh). Never a position or a place.
private let carLog = OSLog(subsystem: "app.roadlesstravelled", category: "car")
private func note(_ what: String) { os_log("[rlt-car] %{public}@", log: carLog, type: .default, what) }

/// The practice run may ask for fewer of Apple's parts, one try after another, to find which of them goes wrong (run 128). On a Mac's
/// pretend iPhone only: everywhere else it is always all of them. "day", "lost" and "cut" are all of them too: by day,
/// with no position ever coming, and with the map's first request going nowhere. "killed" looks for a way back from Apple's fault of run 148.
private enum Parts: String {
  case all, buttons, bare, day, lost, cut, killed
  static var wanted: Parts {
    #if targetEnvironment(simulator)
    let file = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first?.appendingPathComponent("rlt-car-try")
    return file.flatMap { try? String(contentsOf: $0, encoding: .utf8) }.flatMap { Parts(rawValue: $0.trimmingCharacters(in: .whitespacesAndNewlines)) } ?? .all
    #else
    return .all
    #endif
  }
}

@objc(RLTCarScene)
final class RLTCarScene: UIResponder, CPTemplateApplicationSceneDelegate {
  private var window: CPWindow?
  private var screen: RLTCarMap?
  private var buttons: RLTCarButtons?
  private var template: CPMapTemplate?
  private var words: CPNavigationAlert?
  private weak var home: CPInterfaceController?
  /// The car made our screen while the app was behind. CarPlay does that when the app ends while the car shows it, and then never puts our map up
  /// (run 148; the same is told of other makers' maps). Apple's buttons are there, and the car's own background where the map should be.
  private var behind = false
  private var since: Date?

  func templateApplicationScene(_ scene: CPTemplateApplicationScene, didConnect interfaceController: CPInterfaceController, to window: CPWindow) {
    let size = window.bounds.size
    note("connected \(Int(size.width))x\(Int(size.height)) at \(Int(window.traitCollection.displayScale)), \(scene.contentStyle == .dark ? "night" : "day")")
    let parts = Parts.wanted
    note("parts: \(parts.rawValue)")
    home = interfaceController
    let screen = RLTCarMap(night: scene.contentStyle == .dark && parts != .day, lost: parts == .lost, cut: parts == .cut)
    window.rootViewController = screen
    window.isHidden = false
    let template = CPMapTemplate(), buttons = RLTCarButtons(map: screen)
    if parts != .bare { buttons.fill(template) }
    // Apple puts its bar away after a few seconds, and our buttons with it unless told not to (run 136): a driver would have to touch the map
    // first to find them. They stay
    template.automaticallyHidesNavigationBar = false
    template.hidesButtonsWithNavigationBar = false
    screen.onWaiting = { [weak self] what in self?.say(what) }
    screen.onFound = { [weak self] in self?.unsay() }
    self.window = window
    self.screen = screen
    self.buttons = buttons
    self.template = template
    since = Date()
    interfaceController.setRootTemplate(template, animated: false) { done, error in
      note(done ? "buttons shown" : "buttons NOT shown: \(error?.localizedDescription ?? "no reason given")")
    }
  }

  func templateApplicationScene(_ scene: CPTemplateApplicationScene, didDisconnect interfaceController: CPInterfaceController, from window: CPWindow) {
    note("disconnected")
    screen?.stop()
    window.rootViewController = nil // the map goes, and stops drawing
    self.window = nil
    screen = nil
    buttons = nil
    template = nil
    words = nil
    behind = false
    since = nil
  }

  /// What is missing, said in Apple's own panel, since nothing but a map may be drawn on the map. It goes by itself when that comes.
  private func say(_ what: RLTCarMap.Missing) {
    guard let template else { return }
    unsay()
    let words: (title: String, more: String)
    switch what {
    case .position: words = ("Finding where you are", "The map will follow you when it knows")
    case .permission: words = ("Location is off", "So the map can't follow you")
    case .map: words = ("Waiting for the map", "It comes by itself when there is signal")
    }
    let panel = CPNavigationAlert(
      titleVariants: [words.title], subtitleVariants: [words.more],
      image: nil, primaryAction: CPAlertAction(title: "OK", style: .default, handler: { _ in }), secondaryAction: nil, duration: 0)
    template.present(navigationAlert: panel, animated: true)
    self.words = panel
    note("said: \(words.title)")
  }
  private func unsay() {
    guard words != nil else { return }
    words = nil
    template?.dismissNavigationAlert(animated: true) { _ in }
  }

  // whether the car's screen is really the one in front, and whether the app counts as in front with the phone put away
  private func state(_ now: String) {
    let app = UIApplication.shared.applicationState
    note("scene \(now), app \(app == .active ? "active" : app == .inactive ? "inactive" : "background")")
  }
  func sceneWillEnterForeground(_ scene: UIScene) { state("coming to the front") }
  func sceneDidBecomeActive(_ scene: UIScene) {
    state("in front")
    // opened by a driver it is in front within a second of being made, in every run so far. Made behind, it waits there until it is opened
    if let made = since, Date().timeIntervalSince(made) > 3 {
      behind = true
      note("connected in the background")
    }
    since = nil
    screen?.inFront()
    #if targetEnvironment(simulator)
    if behind, Parts.wanted == .killed { wayBack(scene) }
    #endif
  }
  func sceneWillResignActive(_ scene: UIScene) { state("leaving the front") }
  func sceneDidEnterBackground(_ scene: UIScene) {
    state("put away")
    screen?.away()
  }

  #if targetEnvironment(simulator)
  /// The practice run only: one thing after another that might make CarPlay put our map up after all. tools/live-test/car.sh looks after each.
  private func wayBack(_ scene: UIScene) {
    behind = false
    let session = scene.session
    let tries: [(name: String, go: () -> Void)] = [
      ("window", { [weak self] in
        guard let window = self?.window else { return }
        let was = window.rootViewController
        window.isHidden = true
        window.rootViewController = nil
        window.rootViewController = was
        window.isHidden = false
      }),
      ("template", { [weak self] in
        guard let self, let home = self.home, let template = self.template else { return }
        home.setRootTemplate(template, animated: false) { _, _ in }
      }),
      ("wake", { UIApplication.shared.requestSceneSessionActivation(session, userActivity: nil, options: nil) { note("wake: \($0.localizedDescription)") } }),
      ("end", { UIApplication.shared.requestSceneSessionDestruction(session, options: nil) { note("end: \($0.localizedDescription)") } }),
    ]
    for (i, one) in tries.enumerated() {
      DispatchQueue.main.asyncAfter(deadline: .now() + 25 * Double(i + 1)) {
        note("way back: \(one.name)")
        one.go()
      }
    }
  }
  #endif

  func contentStyleDidChange(_ contentStyle: UIUserInterfaceStyle) {
    screen?.show(night: contentStyle == .dark && Parts.wanted != .day)
  }
}

/// The map itself. Apple allows a map and nothing else under its own buttons.
final class RLTCarMap: UIViewController, MLNMapViewDelegate {
  private var night: Bool
  enum Missing { case position, permission, map }
  private let lost: Bool
  private var cut: Bool
  private var map: MLNMapView?
  private let credit = UILabel()
  private var drawn = false
  private var found = false
  private var retry: Timer?
  private var wait: Timer?
  private var roadsFrom: Date?
  private var arrived = false // a piece of the map itself, from the network or kept on the phone
  private var again: Timer?
  private var asked = 0
  private var noted = 0
  private var told = false
  private var front = false
  /// Something the driver would miss hasn't come after a while.
  var onWaiting: ((Missing) -> Void)?
  var onFound: (() -> Void)?

  init(night: Bool, lost: Bool, cut: Bool) {
    self.night = night
    self.cut = cut
    self.lost = lost
    super.init(nibName: nil, bundle: nil)
  }
  @available(*, unavailable) required init?(coder: NSCoder) { fatalError("made in code only") }

  /// The phone's own main map, by day and the blue night, with the gold of their own roads in it (src/__tests__/carMaps.test.ts makes both).
  private var style: URL? {
    #if targetEnvironment(simulator)
    // the practice run's "cut": the first time, a map whose address answers nobody
    if cut, let real = Bundle.main.url(forResource: "rlt-car-night", withExtension: "json"), let text = try? String(contentsOf: real, encoding: .utf8) {
      let file = FileManager.default.temporaryDirectory.appendingPathComponent("rlt-car-cut.json")
      try? text.replacingOccurrences(of: "https://tiles.openfreemap.org/planet", with: "https://127.0.0.1:9/planet").write(to: file, atomically: true, encoding: .utf8)
      return file
    }
    #endif
    return ours
  }
  private var ours: URL? { Bundle.main.url(forResource: night ? "rlt-car-night" : "rlt-car-day", withExtension: "json") }

  override func viewDidLoad() {
    super.viewDidLoad()
    let map = MLNMapView(frame: view.bounds, styleURL: style)
    map.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    map.delegate = self
    map.preferredFramesPerSecond = MLNMapViewPreferredFramesPerSecond(rawValue: 30) // smooth enough at arm's length, and half the work
    // the credit is our own words below: these are for fingers, which don't reach the map in a car
    map.logoView.isHidden = true
    map.attributionButton.isHidden = true
    map.compassView.isHidden = true
    map.tintColor = UIColor(red: 0.84, green: 0.39, blue: 0.25, alpha: 1)
    // never asks for anything from the car: that is for the phone's own pages, standing still
    map.shouldRequestAuthorizationToUseLocationServices = false
    view.addSubview(map)
    self.map = map
    // until a position comes: where the phone last was. It doesn't know even that: the world from far up, which is land and not one blue
    if let last = known { map.setCenter(last, zoomLevel: 15, animated: false) } else { map.setCenter(CLLocationCoordinate2D(latitude: 30, longitude: 15), zoomLevel: 1.5, animated: false) }

    credit.text = " © OpenStreetMap, OpenMapTiles, OpenFreeMap "
    credit.font = .systemFont(ofSize: 9)
    credit.layer.cornerRadius = 3
    credit.clipsToBounds = true
    credit.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(credit)
    NSLayoutConstraint.activate([
      credit.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 6),
      credit.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -4),
    ])
    colour()
  }

  /// The map asks for the list of its tiles once. If that one request fails on its secure connection, MapLibre never tries again, and there is
  /// no land, street or name for the rest of the drive: one weak moment of signal is enough (run 143). So while nothing at all has come, it is
  /// given its map again: after 10 seconds, 20 more, and then every 30. Only while the car shows it: behind, it asks for nothing and needs nothing.
  private func watch() {
    again?.invalidate()
    guard front, !arrived else { return }
    again = Timer.scheduledTimer(timeInterval: TimeInterval(min(30, 10 * (asked + 1))), target: self, selector: #selector(askAgain), userInfo: nil, repeats: false)
  }
  @objc private func askAgain() {
    guard !arrived else { return }
    asked += 1
    let wasCut = cut
    cut = false
    note("no map yet, asking again (\(asked))")
    if asked >= 2, found, !told {
      told = true
      onWaiting?(.map)
    }
    // a build whose map library keeps a lost request open and asks again by itself (MLRNAskAgain, patches/): a new map would only throw that away
    if wasCut || NSClassFromString("MLRNAskAgain") == nil { map?.styleURL = style }
    watch()
  }

  // how each piece of the map was answered: how big a piece, never which one. Not said on the main thread
  nonisolated func mapView(_ mapView: MLNMapView, tileDidTriggerAction operation: MLNTileOperation, x: Int, y: Int, z: Int, wrap: Int, overscaledZ: Int, sourceID: String) {
    guard sourceID == "openmaptiles" else { return }
    let came = operation == .loadFromNetwork || operation == .loadFromCache
    guard came || operation == .requestedFromNetwork || operation == .error else { return }
    let what = operation == .loadFromNetwork ? "came" : operation == .loadFromCache ? "was kept here" : operation == .error ? "failed" : "asked for"
    DispatchQueue.main.async { [weak self] in self?.piece(what, size: z, came: came) }
  }
  private func piece(_ what: String, size: Int, came: Bool) {
    noted += 1
    if noted <= 60 { note("tile, zoom \(size): \(what)") }
    guard came, !arrived else { return }
    arrived = true
    again?.invalidate()
    note("the map has come")
    if found { onFound?() }
  }

  private var allowed: Bool {
    let now = CLLocationManager().authorizationStatus
    return now == .authorizedAlways || now == .authorizedWhenInUse
  }
  private var known: CLLocationCoordinate2D? { lost || !allowed ? nil : CLLocationManager().location?.coordinate }

  /// The car's screen is in front: look for the car, and for roads the phone has written down since.
  func inFront() {
    front = true
    watch()
    locate()
    if let style = map?.style { roads(style) }
    guard !found else { return }
    if retry == nil { retry = Timer.scheduledTimer(timeInterval: 10, target: self, selector: #selector(locate), userInfo: nil, repeats: true) }
    if wait == nil { wait = Timer.scheduledTimer(timeInterval: known == nil ? 4 : 12, target: self, selector: #selector(waited), userInfo: nil, repeats: false) }
  }
  func away() {
    front = false
    again?.invalidate()
  }
  @objc private func waited() { if !found { onWaiting?(allowed ? .position : .permission) } }

  /// Before the map goes, or the clocks would keep it.
  func stop() {
    retry?.invalidate()
    wait?.invalidate()
    again?.invalidate()
  }

  /// Asks the phone for positions. The map asks by itself only while it is drawing, and the car may make it before that: then it never
  /// asked at all, and stood over the sea at nought north, nought east (run 136). So it is asked for it, each time it may have been missed.
  @objc private func locate() {
    guard let map, !found, !lost, allowed else { return }
    map.showsUserLocation = true
    map.locationManager.startUpdatingLocation()
  }

  func mapView(_ mapView: MLNMapView, didUpdate userLocation: MLNUserLocation?) {
    guard !found, userLocation?.location != nil else { return }
    found = true
    retry?.invalidate()
    wait?.invalidate()
    note("first position")
    onFound?()
    follow()
  }

  /// Back to the car, looking the way it is going.
  func follow() {
    guard let map else { return }
    guard found, let here = map.userLocation?.location else { locate(); return }
    if map.zoomLevel < 10 { map.setCenter(here.coordinate, zoomLevel: 15, animated: false) }
    map.setUserTrackingMode(.followWithCourse, animated: true, completionHandler: nil)
  }

  /// Their own roads, gold: the phone's app writes them down when its map has them (src/services/carRoads.ts), in this phone's own folder.
  private func roads(_ style: MLNStyle) {
    guard let source = style.source(withIdentifier: "rlt-explored") as? MLNShapeSource,
      let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first?.appendingPathComponent("car-roads.json") else { return }
    let made = (try? FileManager.default.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date
    guard made != roadsFrom else { return }
    roadsFrom = made
    if made == nil { source.shape = MLNShapeCollectionFeature(shapes: []) } else { source.url = file }
    note(made == nil ? "no roads of their own here" : "their own roads are on")
  }

  func show(night: Bool) {
    guard night != self.night else { return }
    self.night = night
    note(night ? "night" : "day")
    drawn = false
    map?.styleURL = style
    arrived = false
    asked = 0
    told = false
    watch()
    colour()
  }

  private func colour() {
    credit.textColor = night ? UIColor(red: 0.96, green: 0.94, blue: 0.90, alpha: 1) : UIColor(red: 0.09, green: 0.19, blue: 0.18, alpha: 1)
    credit.backgroundColor = night ? UIColor(red: 0.04, green: 0.12, blue: 0.11, alpha: 0.85) : UIColor(red: 1, green: 0.97, blue: 0.91, alpha: 0.85)
  }

  func zoom(by step: Double) {
    guard let map else { return }
    map.setZoomLevel(min(18, max(3, map.zoomLevel + step)), animated: true)
  }

  /// Moved by hand: it stays where it was put until "back to the car".
  func move(_ x: CGFloat, _ y: CGFloat, animated: Bool) {
    guard let map else { return }
    map.userTrackingMode = .none
    map.setCenter(map.convert(CGPoint(x: map.bounds.midX + x, y: map.bounds.midY + y), toCoordinateFrom: map), animated: animated)
  }
  var reach: CGSize { CGSize(width: view.bounds.width * 0.25, height: view.bounds.height * 0.25) }

  func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
    note("style loaded, \(style.layers.count) layers")
    roadsFrom = nil
    roads(style)
  }
  func mapViewDidFinishRenderingMap(_ mapView: MLNMapView, fullyRendered: Bool) {
    locate()
    guard fullyRendered, !drawn else { return }
    drawn = true
    note("map drawn, zoom \(Int(mapView.zoomLevel))")
  }
  func mapViewDidFailLoadingMap(_ mapView: MLNMapView, withError error: Error) { note("map NOT loaded: \(error.localizedDescription)") }
}

/// Apple's own buttons over the map: closer, further out, move it, and back to the car. A map that can be moved has to have the third.
final class RLTCarButtons: NSObject, CPMapTemplateDelegate {
  private weak var map: RLTCarMap?
  private var last = CGPoint.zero
  init(map: RLTCarMap) { self.map = map }

  func fill(_ template: CPMapTemplate) {
    template.mapDelegate = self
    let button = { (picture: String, press: @escaping () -> Void) -> CPMapButton in
      let b = CPMapButton { _ in
        note("pressed: \(picture)")
        press()
      }
      b.image = UIImage(systemName: picture)
      return b
    }
    template.mapButtons = [
      button("plus") { [weak self] in self?.map?.zoom(by: 1) },
      button("minus") { [weak self] in self?.map?.zoom(by: -1) },
      button("arrow.up.and.down.and.arrow.left.and.right") { [weak template] in template?.showPanningInterface(animated: true) },
      button("location.fill") { [weak self] in self?.map?.follow() },
    ]
  }

  func mapTemplateDidShowPanningInterface(_ mapTemplate: CPMapTemplate) {
    mapTemplate.trailingNavigationBarButtons = [CPBarButton(title: "Done") { [weak mapTemplate] _ in mapTemplate?.dismissPanningInterface(animated: true) }]
  }
  func mapTemplateDidDismissPanningInterface(_ mapTemplate: CPMapTemplate) { mapTemplate.trailingNavigationBarButtons = [] }

  // arrows, for a car with a knob
  func mapTemplate(_ mapTemplate: CPMapTemplate, panWith direction: CPMapTemplate.PanDirection) {
    guard let map else { return }
    let x = (direction.contains(.right) ? 1 : 0) - (direction.contains(.left) ? 1 : 0), y = (direction.contains(.down) ? 1 : 0) - (direction.contains(.up) ? 1 : 0)
    map.move(CGFloat(x) * map.reach.width, CGFloat(y) * map.reach.height, animated: true)
  }
  // a finger, for a car with a touchscreen
  func mapTemplateDidBeginPanGesture(_ mapTemplate: CPMapTemplate) { last = .zero }
  func mapTemplate(_ mapTemplate: CPMapTemplate, didUpdatePanGestureWithTranslation translation: CGPoint, velocity: CGPoint) {
    map?.move(last.x - translation.x, last.y - translation.y, animated: false)
    last = translation
  }
}

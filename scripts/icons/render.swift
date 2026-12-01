import AppKit
// render each SVG at 8x into a transparent PNG
let dir = CommandLine.arguments[1], out = CommandLine.arguments[2]
for f in try! FileManager.default.contentsOfDirectory(atPath: dir) where f.hasSuffix(".svg") {
  guard let img = NSImage(contentsOf: URL(fileURLWithPath: dir + "/" + f)) else { print("fail", f); continue }
  let w = Int(img.size.width * 8), h = Int(img.size.height * 8)
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  img.draw(in: NSRect(x: 0, y: 0, width: w, height: h))
  NSGraphicsContext.restoreGraphicsState()
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out + "/" + f.replacingOccurrences(of: ".svg", with: ".png")))
}

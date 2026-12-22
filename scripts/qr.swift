import Vision
import Foundation
let dir = CommandLine.arguments[1]
let all = try! FileManager.default.contentsOfDirectory(atPath: dir)
let files = all.filter({ $0.hasSuffix(".jpeg") }).sorted()
for f in files {
  let url = URL(fileURLWithPath: dir + "/" + f)
  let req = VNDetectBarcodesRequest()
  req.symbologies = [VNBarcodeSymbology.qr]
  let h = VNImageRequestHandler(url: url, options: [:])
  try? h.perform([req])
  var out: [String] = []
  for r in (req.results ?? []) { if let s = r.payloadStringValue { out.append(s) } }
  print(f + "\t" + (out.isEmpty ? "-" : out.joined(separator: " | ")))
}

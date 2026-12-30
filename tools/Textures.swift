// Optional macOS asset build from the repository root: swift tools/Textures.swift
// Only the background rain and radial lighting are static. GPUI draws the
// foreground strands from their 3D positions with every change of view.
import AppKit

var seed = 139
func random() -> Double {
    seed = seed * 16807 % 2147483647
    return Double(seed) / 2147483647
}

let space = CGColorSpace(name: CGColorSpace.sRGB)!
func color(_ rgb: Int, _ alpha: Double = 1) -> CGColor {
    let channels = [16, 8, 0].map { CGFloat((rgb >> $0) & 255) / 255 }
    return CGColor(colorSpace: space, components: channels + [CGFloat(alpha)])!
}

func draw(_ name: String, _ width: Int, _ height: Int, _ render: (CGContext) -> Void) throws {
    let g = CGContext(data: nil, width: width * 2, height: height * 2, bitsPerComponent: 8,
                      bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    g.scaleBy(x: 2, y: 2)
    render(g)
    let bitmap = NSBitmapImageRep(cgImage: g.makeImage()!)
    try bitmap.representation(using: .png, properties: [:])!
        .write(to: URL(fileURLWithPath: "mods/agent-map/\(name).png"))
}

let symbols = Array("ﾁﾊﾂｻｹ01ﾌﾒｱﾕﾃｬﾏｷｦﾗﾜｾｻﾉｮﾘｵｼﾙﾈｳﾄﾝﾛｶｽﾚﾎﾑﾑｵﾄｼｷ01ｼﾂﾇﾖﾅﾊｸｽｾｺﾈｺﾂﾖﾏ7810")
let palette = [0x063118, 0x075125, 0x0a6c30, 0x19ad4b, 0x42ef79, 0xa2ffbc]
let glyphs = symbols.map { symbol in
    CTLineCreateWithAttributedString(NSAttributedString(string: String(symbol), attributes: [
        .font: NSFont(name: "HiraginoSans-W3", size: 19)!,
        NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true
    ]))
}

func glyph(_ g: CGContext, _ x: Double, _ y: Double, _ size: Double, _ light: Int, _ alpha: Double = 1) {
    let line = glyphs[Int(random() * Double(glyphs.count))]
    g.setFillColor(color(palette[light], alpha))
    g.textMatrix = CGAffineTransform(scaleX: size / 24, y: size / 24)
    g.textPosition = CGPoint(x: x - size * 0.22, y: y - size * 0.28)
    CTLineDraw(line, g)
}

try draw("rain", 1440, 900) { g in
    g.setFillColor(color(0x000704))
    g.fill(CGRect(x: 0, y: 0, width: 1440, height: 900))
    for x in stride(from: 7.0, to: 1440, by: 14) {
        var y = 900 + random() * 180
        while y > 0 {
            let count = Int(16 + random() * 35), light = 0.16 + random() * 0.48
            for j in 0..<count {
                let alpha = light * (0.06 + pow(Double(j) / Double(count), 1.4))
                glyph(g, x, y, 14, j == count - 1 ? 2 : 0, alpha)
                y -= 15
            }
            y -= random() * 90
        }
    }
}

try draw("sphere", 800, 800) { g in
    let radius = 330.0
    g.translateBy(x: 400, y: 400)
    func halo(_ r: Double, _ colors: [CGColor], _ stops: [CGFloat]) {
        let gradient = CGGradient(colorsSpace: space, colors: colors as CFArray, locations: stops)!
        g.drawRadialGradient(gradient, startCenter: .zero, startRadius: 0, endCenter: .zero,
                             endRadius: r, options: [])
    }
    halo(400, [color(0x03200d), color(0x001208), color(0x002a0e, 0)], [0, 0.7, 1])
    halo(radius, [color(0x000d06), color(0x001607), color(0x032810), color(0x09491e), color(0x0c552b)],
         [0, 0.75, 0.95, 0.992, 1])
    halo(radius, [color(0x000a04, 0.86), color(0x001007, 0.64), color(0x00230d, 0.32), color(0x00d565, 0.05)],
         [0, 0.65, 0.91, 1])
    g.setStrokeColor(color(0x46f583, 0.40))
    g.strokeEllipse(in: CGRect(x: -radius, y: -radius, width: 2 * radius, height: 2 * radius))
}

// A 6 by 6 patch draws four times as many glyphs per GPUI image. Stack
// three steps on each meridian to complete an 18-character light cycle.
for variant in 0..<4 {
    let phases = (0..<6).map { _ in random() * 18 }
    for step in 0..<3 {
        try draw("strand-\(variant * 3 + step)", 96, 96) { g in
            for column in 0..<6 {
                for row in 0..<6 {
                    let v = (Double(step * 6 + row) + phases[column]).truncatingRemainder(dividingBy: 18) / 18
                    glyph(g, Double(column * 16 + 8), Double(88 - row * 16), 14, Int(pow(v, 2.2) * 5.05))
                }
            }
        }
    }
}

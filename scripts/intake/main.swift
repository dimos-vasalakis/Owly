// PlainPaper local intake helper.
//
// macOS-only, standard-framework-only: PDFKit extracts PDF text, Vision runs
// OCR on images, CoreGraphics/CoreText generate the synthetic fixtures.
// No network calls. No third-party dependencies.
//
// Build:  swiftc -O scripts/intake/main.swift -o .build/plainpaper-intake \
//           -framework PDFKit -framework Vision -framework AppKit
// Usage:
//   plainpaper-intake pdf <file.pdf>
//   plainpaper-intake image <file.png|jpg>
//   plainpaper-intake make-fixtures <outdir>

import Foundation
import PDFKit
import Vision
import AppKit
import CoreText

func emit(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]),
          let text = String(data: data, encoding: .utf8) else {
        FileHandle.standardError.write(Data("{\"ok\":false,\"error\":\"json_encoding_failed\"}\n".utf8))
        exit(2)
    }
    print(text)
}

func fail(_ code: String, _ message: String) -> Never {
    emit(["ok": false, "error": code, "message": message])
    exit(1)
}

func pdfText(_ path: String) {
    guard let doc = PDFDocument(url: URL(fileURLWithPath: path)) else {
        fail("pdf_unreadable", "Could not open the PDF.")
    }
    var pages: [String] = []
    for i in 0..<doc.pageCount {
        guard let page = doc.page(at: i) else { continue }
        pages.append(page.string ?? "")
    }
    let text = pages.joined(separator: "\n")
    let usable = text.trimmingCharacters(in: .whitespacesAndNewlines)
    if usable.isEmpty {
        emit([
            "ok": false,
            "error": "pdf_no_text",
            "message": "The PDF opened but contained no selectable text. It may be a scan; use image OCR instead.",
            "pages": doc.pageCount,
        ])
        exit(1)
    }
    emit([
        "ok": true,
        "kind": "pdf",
        "pages": doc.pageCount,
        "text": text,
        "characters": text.count,
    ])
}

func imageText(_ path: String) {
    guard let image = NSImage(contentsOfFile: path),
          let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        fail("image_unreadable", "Could not open the image.")
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    request.recognitionLanguages = ["en-US", "el-GR"]
    let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
    do {
        try handler.perform([request])
    } catch {
        fail("ocr_failed", "OCR failed: \(error.localizedDescription)")
    }
    let observations = request.results ?? []
    let lines = observations.compactMap { $0.topCandidates(1).first?.string }
    let confidences = observations.compactMap { $0.topCandidates(1).first?.confidence }
    let text = lines.joined(separator: "\n")
    let average = confidences.isEmpty ? 0 : confidences.reduce(0, +) / Float(confidences.count)
    if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        emit([
            "ok": false,
            "error": "ocr_empty",
            "message": "No text was detected. The photo may be blank, too dark, or out of focus.",
            "lines": 0,
        ])
        exit(1)
    }
    emit([
        "ok": true,
        "kind": "image",
        "text": text,
        "characters": text.count,
        "lines": lines.count,
        "average_confidence": Double(average),
    ])
}

// MARK: - Synthetic fixture generation

let fixtureText = """
SYNTHETIC FIXTURE — not a real document. All names, organizations, amounts, and identifiers are fictional.

MERIDIAN BENEFIT INSURANCE CO.
Claims Department · P.O. Box 4190 · Springfield, IL

January 2, 2027

Claim No. MB-2026-118734

RE: Decision on your claim for physiotherapy expenses

Dear Ms. Whitfield,

We are unable to approve payment of the requested amount of $412.00.

YOU HAVE THE RIGHT TO APPEAL. Any appeal must be received in writing by January 14, 2027.

Sincerely,
R. Alvarez
Claims Adjuster, Meridian Benefit Insurance Co.
"""

func drawText(in context: CGContext, text: String, rect: CGRect, fontSize: CGFloat) {
    let font = CTFontCreateWithName("Helvetica" as CFString, fontSize, nil)
    let attributes: [NSAttributedString.Key: Any] = [
        NSAttributedString.Key(kCTFontAttributeName as String): font,
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(gray: 0, alpha: 1),
    ]
    let attributed = NSAttributedString(string: text, attributes: attributes)
    let framesetter = CTFramesetterCreateWithAttributedString(attributed)
    let path = CGPath(rect: rect, transform: nil)
    let frame = CTFramesetterCreateFrame(framesetter, CFRangeMake(0, 0), path, nil)
    CTFrameDraw(frame, context)
}

func makeFixtures(_ outdir: String) {
    let fm = FileManager.default
    do {
        try fm.createDirectory(atPath: outdir, withIntermediateDirectories: true)
    } catch {
        fail("fixtures_dir_failed", error.localizedDescription)
    }

    // PDF
    let pdfPath = (outdir as NSString).appendingPathComponent("synthetic-insurance-letter.pdf")
    var mediaBox = CGRect(x: 0, y: 0, width: 612, height: 792)
    guard let consumer = CGDataConsumer(url: URL(fileURLWithPath: pdfPath) as CFURL),
          let ctx = CGContext(consumer: consumer, mediaBox: &mediaBox, nil) else {
        fail("pdf_create_failed", "Could not create the PDF context.")
    }
    ctx.beginPDFPage(nil)
    ctx.saveGState()
    // PDF origin is bottom-left; CoreText draws bottom-up.
    ctx.textMatrix = .identity
    drawText(in: ctx, text: fixtureText, rect: CGRect(x: 54, y: 72, width: 504, height: 648), fontSize: 12)
    ctx.restoreGState()
    ctx.endPDFPage()
    ctx.closePDF()

    // PNG
    let pngPath = (outdir as NSString).appendingPathComponent("synthetic-insurance-letter.png")
    let width = 1240
    let height = 1600
    guard let bitmap = CGContext(
        data: nil,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else {
        fail("image_create_failed", "Could not create the image context.")
    }
    bitmap.setFillColor(CGColor(gray: 1, alpha: 1))
    bitmap.fill(CGRect(x: 0, y: 0, width: width, height: height))
    drawText(in: bitmap, text: fixtureText, rect: CGRect(x: 80, y: 120, width: width - 160, height: height - 240), fontSize: 26)
    guard let cgImage = bitmap.makeImage(),
          let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: pngPath) as CFURL, "public.png" as CFString, 1, nil) else {
        fail("image_write_failed", "Could not write the PNG.")
    }
    CGImageDestinationAddImage(dest, cgImage, nil)
    if !CGImageDestinationFinalize(dest) {
        fail("image_write_failed", "Could not finalize the PNG.")
    }

    // Blank photo: proves the honest "no text detected" failure path.
    let blankPath = (outdir as NSString).appendingPathComponent("empty-scan.png")
    guard let blank = CGContext(
        data: nil, width: 800, height: 1000, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { fail("image_create_failed", "Could not create the blank image context.") }
    blank.setFillColor(CGColor(gray: 0.97, alpha: 1))
    blank.fill(CGRect(x: 0, y: 0, width: 800, height: 1000))
    guard let blankImage = blank.makeImage(),
          let blankDest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: blankPath) as CFURL, "public.png" as CFString, 1, nil) else {
        fail("image_write_failed", "Could not write the blank PNG.")
    }
    CGImageDestinationAddImage(blankDest, blankImage, nil)
    if !CGImageDestinationFinalize(blankDest) {
        fail("image_write_failed", "Could not finalize the blank PNG.")
    }

    emit([
        "ok": true,
        "kind": "fixtures",
        "pdf": pdfPath,
        "png": pngPath,
        "blank": blankPath,
        "note": "Synthetic only. Contains no real personal data.",
    ])
}

let args = CommandLine.arguments
guard args.count >= 3 else {
    fail("usage", "Usage: plainpaper-intake pdf <file> | image <file> | make-fixtures <outdir>")
}
switch args[1] {
case "pdf": pdfText(args[2])
case "image": imageText(args[2])
case "make-fixtures": makeFixtures(args[2])
default: fail("usage", "Unknown command \(args[1]).")
}

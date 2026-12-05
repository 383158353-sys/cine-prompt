import AppKit
import Foundation

let pasteboard = NSPasteboard.general
let options: [NSPasteboard.ReadingOptionKey: Any] = [.urlReadingFileURLsOnly: true]
let urls = pasteboard.readObjects(forClasses: [NSURL.self], options: options) as? [URL] ?? []
let extensions: Set<String> = ["png", "jpg", "jpeg", "webp"]
let paths = urls.filter { $0.isFileURL && extensions.contains($0.pathExtension.lowercased()) }
    .prefix(5).map(\.path)
FileHandle.standardOutput.write(try JSONEncoder().encode(paths))

# Limitations

These come from Media Encoder and its scripting:

- **The server can only control a copy of Media Encoder that it started.** If you opened Media Encoder yourself, close it once. Its queue is kept.
- The server knows only the jobs it added. It cannot list items that you or Premiere Pro added, but starting the queue encodes them too, and `clear_queue`
  removes them.
- When Media Encoder is closed, the server forgets its jobs. Items that were waiting are still in Media Encoder's queue.
- **HEVC (H.265) is not possible.** Media Encoder refuses it in scripts. MPEG Preview, P2 Movie and Wraptor DCP are not offered either: the last two write
  folders of their own.
- Media Encoder decides the frame rate of numbered images, usually 29.97 frames per second.
- Stopping leaves an unfinished file, and the stopped item is not continued.
- Blu-ray and DVD formats write picture and sound to separate files. The job names the picture file.
- While Media Encoder shows a dialog, it may not answer.
- Media Encoder crashed once in testing, when the queue was started while it was already running. The server no longer does that.

These are limits of this project:

- **macOS is not tested in Media Encoder.** CI runs the server, its simulated tests and the installer there.
- **Media Encoder 2023 to 2026 are not tested.** Versions before 23.3 lack functions that the script needs.
- Cropping, rotating, effects, captions and most other export settings come only from the preset. Save your own preset in Media Encoder for these.
- Premiere Pro and After Effects projects and watch folders are not supported.
- The server uses stdio only, so clients that need a web address cannot connect.

What has been tested in Media Encoder is in [TEST_REPORT.md](TEST_REPORT.md).

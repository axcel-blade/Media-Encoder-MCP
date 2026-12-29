# Supported features

| Feature | Media Encoder 2027 on Windows | Notes |
|---|---|---|
| Start and connect | Tested | Only a copy that the server started |
| 30 formats, such as H.264, ProRes, MXF, animated GIF, PNG, WAV and MP3 | Tested | One encode each with the default preset. See `list_formats`. |
| HEVC | Not possible | Media Encoder refuses it in scripts |
| Presets of Media Encoder | Tested | |
| Your own presets | Not tested | Found in `Documents/Adobe/Adobe Media Encoder/<version>/Presets` |
| Size, frame rate and bitrate | Tested | If the preset has the setting |
| Trim | Tested | |
| Several files in one call | Tested | |
| Join files | Tested | |
| Numbered images to video, and video to numbered images | Tested | |
| Read size, length, frame rate and sound of a file | Tested | |
| Follow, start, pause, stop and clear the queue | Tested | |
| `media-encoder://jobs` resource | Tested | Same data as `list_jobs` |
| `deliver_video` prompt | Not tested | Uses only tools that are tested |

macOS and Media Encoder 2023 to 2026 are not tested in Media Encoder ([TEST_REPORT.md](TEST_REPORT.md)). What is missing is in [LIMITATIONS.md](LIMITATIONS.md).

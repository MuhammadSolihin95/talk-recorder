// ----- Settings -----
const MAX_SECONDS = 5 * 60; // the time limit: minutes * 60
const MAX_RECORDINGS = 10;
const STOP_DELAY = 1000; // ignore Stop clicks for the first 1 second (1000 milliseconds)

// ----- Parts of the page we need to change -----
const timer = document.getElementById("timer");
const recordButton = document.getElementById("recordButton");
const message = document.getElementById("message");
const count = document.getElementById("count");
const emptyText = document.getElementById("emptyText");
const list = document.getElementById("list");

// ----- Things to remember -----
let recorder = null; // the browser's recorder, or null when not recording
let startTime = 0; // when this recording began
let clock = null; // the repeating timer
let nextNumber = 1; // the number for the next recording

// Show the time limit on the page as soon as it opens
document.getElementById("limit").textContent = limitInWords(MAX_SECONDS);
timer.textContent = "0:00 / " + formatTime(MAX_SECONDS);

// One button does two jobs: start and stop
recordButton.addEventListener("click", () => {
  if (recorder) {
    // Too soon? Then it is probably a double click, so ignore it
    if (Date.now() - startTime < STOP_DELAY) return;
    stopRecording();
  } else {
    startRecording();
  }
});

// "async" lets us use "await", which waits for something slow to finish
async function startRecording() {
  // Block extra clicks while the browser asks for permission
  recordButton.disabled = true;
  message.textContent = "Please allow the microphone.";

  let microphone;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(microphone);
    prepareRecorder(microphone);
    recorder.start();
  } catch (error) {
    // We land here if anything above went wrong
    console.error(error);
    if (microphone) turnOff(microphone);
    recorder = null;
    message.textContent = explainError(error);
    updatePage();
    return;
  }

  // Pause any playback, so it does not end up in the new recording
  document.querySelectorAll("audio").forEach((player) => player.pause());

  startTime = Date.now();
  clock = setInterval(updateTimer, 200); // check the time 5 times a second
  updateTimer();
  message.textContent = "Recording...";
  updatePage();
}

// Tell the recorder what to do with the sound
function prepareRecorder(microphone) {
  const pieces = [];

  // The browser hands us the recorded sound here
  recorder.addEventListener("dataavailable", (event) => {
    pieces.push(event.data);
  });

  // Runs when recording ends, whatever the reason
  recorder.addEventListener("stop", () => {
    clearInterval(clock);
    turnOff(microphone);

    // Glue the pieces into one audio file (a "blob")
    const blob = new Blob(pieces, { type: recorder.mimeType });
    const seconds = Math.min(secondsSoFar(), MAX_SECONDS);
    recorder = null;

    if (blob.size > 0) {
      addToList(blob, seconds);
      message.textContent =
        seconds >= MAX_SECONDS
          ? "Stopped at " + limitInWords(MAX_SECONDS) + ". Saved to the list."
          : "Saved to the list.";
    } else {
      message.textContent = "No sound was recorded. Please try again.";
    }
    timer.textContent = "0:00 / " + formatTime(MAX_SECONDS);
    updatePage();
  });
}

function stopRecording() {
  // Check first, because stopping twice causes an error
  if (recorder && recorder.state === "recording") {
    recorder.stop(); // this triggers the "stop" code above
  }
}

// Let go of the microphone, so the browser's mic light turns off
function turnOff(microphone) {
  microphone.getTracks().forEach((track) => track.stop());
}

function secondsSoFar() {
  return Math.floor((Date.now() - startTime) / 1000);
}

function updateTimer() {
  const seconds = Math.min(secondsSoFar(), MAX_SECONDS);
  timer.textContent = formatTime(seconds) + " / " + formatTime(MAX_SECONDS);

  // Stop by itself at the time limit
  if (seconds >= MAX_SECONDS) stopRecording();
}

// Build one item in the list
function addToList(blob, seconds) {
  const name = "Recording " + nextNumber;
  const url = URL.createObjectURL(blob); // a temporary address for the audio
  const time = new Date().toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  const item = document.createElement("li");

  const title = document.createElement("strong");
  title.textContent = name;

  const details = document.createElement("div");
  details.textContent = time + ", " + formatTime(seconds) + " long";

  const player = document.createElement("audio");
  player.controls = true; // show the play button and slider
  player.src = url;
  fixLength(player);

  const download = document.createElement("a");
  download.className = "download";
  download.textContent = "Download";
  download.href = url;
  download.download = "recording-" + nextNumber + fileEnding(blob.type);

  const deleteButton = document.createElement("button");
  deleteButton.textContent = "Delete";
  deleteButton.setAttribute("aria-label", "Delete " + name);
  deleteButton.addEventListener("click", () => {
    if (!confirm("Delete " + name + "?")) return;
    player.pause();
    item.remove();
    URL.revokeObjectURL(url); // free the memory
    if (!recorder) message.textContent = "";
    updatePage();
  });

  item.append(title, details, player, download, " ", deleteButton);
  list.prepend(item); // newest goes on top
  nextNumber++;
}

// Chrome does not save the length inside a recording, so the slider breaks.
// Jumping far past the end makes Chrome work out the real length.
function fixLength(player) {
  player.addEventListener(
    "loadedmetadata",
    () => {
      if (player.duration !== Infinity) return;
      player.addEventListener(
        "durationchange",
        () => {
          player.currentTime = 0; // go back to the start
        },
        { once: true },
      );
      player.currentTime = 1e9;
    },
    { once: true },
  );
}

// Make the button, counter and empty text match what is going on
function updatePage() {
  const total = list.children.length;
  const isRecording = recorder !== null;
  const isFull = total >= MAX_RECORDINGS;

  count.textContent = total;
  emptyText.hidden = total > 0;
  recordButton.textContent = isRecording ? "Stop" : "Record";
  recordButton.classList.toggle("recording", isRecording);
  recordButton.disabled = isFull && !isRecording;

  if (isFull) {
    message.textContent =
      "Your list is full. Delete a recording to make a new one.";
  }
}

// Turn 83 into "1:23"
function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return minutes + ":" + rest;
}

// Turn 10 into "10 seconds", 60 into "1 minute" and 90 into "1 minute 30 seconds"
function limitInWords(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const words = [];
  if (minutes > 0)
    words.push(minutes + (minutes === 1 ? " minute" : " minutes"));
  if (rest > 0) words.push(rest + (rest === 1 ? " second" : " seconds"));
  return words.join(" ");
}

// Browsers record in different formats, so pick the matching file ending
function fileEnding(type) {
  if (type.includes("mp4")) return ".m4a";
  if (type.includes("ogg")) return ".ogg";
  return ".webm";
}

// Turn a browser error into a helpful sentence
function explainError(error) {
  if (error.name === "NotAllowedError") {
    return "The microphone is blocked. Allow it in your browser settings, then try again.";
  }
  if (error.name === "NotFoundError") {
    return "No microphone was found. Plug one in, then try again.";
  }
  return "Recording could not start. Try the latest version of Chrome or Safari.";
}

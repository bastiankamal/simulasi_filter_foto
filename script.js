// ===== Elemen halaman =====
const fileInput = document.getElementById("fileInput");
const dropzone = document.getElementById("dropzone");
const viewer = document.querySelector(".viewer");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const info = document.getElementById("info");
const filterButtons = document.querySelectorAll(".filter");
const brightness = document.getElementById("brightness");
const contrast = document.getElementById("contrast");
const brightnessValue = document.getElementById("brightnessValue");
const contrastValue = document.getElementById("contrastValue");
const changeBtn = document.getElementById("changeBtn");
const resetBtn = document.getElementById("resetBtn");
const downloadBtn = document.getElementById("downloadBtn");
const matrixTable = document.getElementById("matrix");
const pixelInfo = document.getElementById("pixelInfo");

const PREVIEW_MAX = 1200; 
const EXPORT_MAX = 4096;  

// ===== Status aplikasi =====
let image = null;
let fileName = "foto";
let originalData = null;
let activeFilter = "original";
let selected = null; 
let frame = null;

// Matriks transformasi (4x4, koordinat homogen)
// Kolom ke-4 adalah vektor translasi (penambahan konstanta)
const FILTERS = {
  original: [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ],
  // Tiap baris sama: hasil = dot product dengan bobot kecerahan
  grayscale: [
    [0.299, 0.587, 0.114, 0],
    [0.299, 0.587, 0.114, 0],
    [0.299, 0.587, 0.114, 0],
    [0, 0, 0, 1],
  ],
  sepia: [
    [0.393, 0.769, 0.189, 0],
    [0.349, 0.686, 0.168, 0],
    [0.272, 0.534, 0.131, 0],
    [0, 0, 0, 1],
  ],
  // v' = 255 - v
  negative: [
    [-1, 0, 0, 255],
    [0, -1, 0, 255],
    [0, 0, -1, 255],
    [0, 0, 0, 1],
  ],
};

// v' = v + b
function brightnessMatrix(b) {
  return [
    [1, 0, 0, b],
    [0, 1, 0, b],
    [0, 0, 1, b],
    [0, 0, 0, 1],
  ];
}

// v' = c(v - 128) + 128
function contrastMatrix(c) {
  const t = 128 * (1 - c);
  return [
    [c, 0, 0, t],
    [0, c, 0, t],
    [0, 0, c, t],
    [0, 0, 0, 1],
  ];
}

// Perkalian matriks A x B
function multiply(A, B) {
  return A.map((row) =>
    B[0].map((_, j) => row.reduce((sum, value, k) => sum + value * B[k][j], 0))
  );
}

function currentMatrix() {
  const F = FILTERS[activeFilter];
  const B = brightnessMatrix(Number(brightness.value));
  const C = contrastMatrix(Number(contrast.value) / 100);
  return multiply(C, multiply(B, F));
}

function transformPixels(source, target, T) {
  const [r0, r1, r2] = T;
  for (let i = 0; i < source.length; i += 4) {
    const r = source[i];
    const g = source[i + 1];
    const b = source[i + 2];

    target[i]     = r0[0] * r + r0[1] * g + r0[2] * b + r0[3];
    target[i + 1] = r1[0] * r + r1[1] * g + r1[2] * b + r1[3];
    target[i + 2] = r2[0] * r + r2[1] * g + r2[2] * b + r2[3];
    target[i + 3] = source[i + 3]; // transparansi tidak diubah
  }
}

// visual na nya
function render() {
  frame = null;
  const T = currentMatrix();
  showMatrix(T);
  brightnessValue.textContent = brightness.value;
  contrastValue.textContent = contrast.value + "%";

  if (!originalData) return;
  const result = ctx.createImageData(originalData.width, originalData.height);
  transformPixels(originalData.data, result.data, T);
  ctx.putImageData(result, 0, 0);
  showPixel(T);
}

function scheduleRender() {
  if (frame === null) frame = requestAnimationFrame(render);
}

function showMatrix(T) {
  matrixTable.innerHTML = T.map(
    (row) => "<tr>" + row.map((v) => `<td>${+v.toFixed(3)}</td>`).join("") + "</tr>"
  ).join("");
}

function showPixel(T) {
  if (!selected) return;
  const i = (selected.y * originalData.width + selected.x) * 4;
  const v = Array.from(originalData.data.slice(i, i + 3));
  const raw = T.slice(0, 3).map(
    (row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2] + row[3]
  );
  const final = Array.from(new Uint8ClampedArray(raw));

  const lines = ["R", "G", "B"].map((name, n) => {
    const [a, b, c, d] = T[n].map((x) => +x.toFixed(3));
    return `${name}' = (${a})(${v[0]}) + (${b})(${v[1]}) + (${c})(${v[2]}) + (${d})\n   = ${raw[n].toFixed(1)} → ${final[n]}`;
  });

  pixelInfo.textContent =
    `Vektor asli : [${v.join(", ")}]\n\n${lines.join("\n")}\n\nVektor hasil: [${final.join(", ")}]`;
}

// up poto
function fitSize(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  return [
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  ];
}

function loadFile(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    alert("File harus berupa gambar.");
    return;
  }

  const url = URL.createObjectURL(file);
  const img = new Image();

  img.onload = () => {
    URL.revokeObjectURL(url);
    image = img;
    fileName = file.name.replace(/\.[^.]+$/, "");

    const [w, h] = fitSize(img.naturalWidth, img.naturalHeight, PREVIEW_MAX);
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);
    originalData = ctx.getImageData(0, 0, w, h);

    canvas.hidden = false;
    dropzone.hidden = true;
    info.textContent = `${file.name} • ${img.naturalWidth} × ${img.naturalHeight} px`;
    [...filterButtons, brightness, contrast, changeBtn, resetBtn, downloadBtn]
      .forEach((el) => (el.disabled = false));
    reset();
  };

  img.onerror = () => {
    URL.revokeObjectURL(url);
    alert("Gambar tidak dapat dibaca. Coba format JPG atau PNG.");
  };

  img.src = url;
}

// reset dan download
function setFilter(name) {
  activeFilter = name;
  filterButtons.forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.filter === name)
  );
  scheduleRender();
}

function reset() {
  brightness.value = 0;
  contrast.value = 100;
  selected = null;
  pixelInfo.textContent = "Klik salah satu titik pada foto.";
  setFilter("original");
}

function download() {
  if (!image) return;
  const output = document.createElement("canvas");
  const [w, h] = fitSize(image.naturalWidth, image.naturalHeight, EXPORT_MAX);
  output.width = w;
  output.height = h;

  const outCtx = output.getContext("2d");
  outCtx.drawImage(image, 0, 0, w, h);
  const data = outCtx.getImageData(0, 0, w, h);
  transformPixels(data.data, data.data, currentMatrix());
  outCtx.putImageData(data, 0, 0);

  output.toBlob((blob) => {
    if (!blob) {
      alert("Gagal menyimpan foto. Coba gunakan foto yang lebih kecil.");
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${fileName}-${activeFilter}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }, "image/png");
}

fileInput.addEventListener("change", () => {
  loadFile(fileInput.files[0]);
  fileInput.value = ""; // file nu sarua gabisa dipilih lagi
});

viewer.addEventListener("dragover", (e) => {
  e.preventDefault();
  viewer.classList.add("dragging");
});
viewer.addEventListener("dragleave", () => viewer.classList.remove("dragging"));
viewer.addEventListener("drop", (e) => {
  e.preventDefault();
  viewer.classList.remove("dragging");
  loadFile(e.dataTransfer.files[0]);
});

filterButtons.forEach((btn) =>
  btn.addEventListener("click", () => setFilter(btn.dataset.filter))
);
brightness.addEventListener("input", scheduleRender);
contrast.addEventListener("input", scheduleRender);
changeBtn.addEventListener("click", () => fileInput.click());
resetBtn.addEventListener("click", reset);
downloadBtn.addEventListener("click", download);

canvas.addEventListener("click", (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
  const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
  selected = {
    x: Math.min(Math.max(x, 0), canvas.width - 1),
    y: Math.min(Math.max(y, 0), canvas.height - 1),
  };
  showPixel(currentMatrix());
});

render();

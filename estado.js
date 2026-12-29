// ================= CREAR ESTADO (solo administrador) =================
// Videos verticales de 8 segundos para estados de WhatsApp e historias de Instagram.
// Se dibuja en un canvas y se graba en el mismo celular: no sube ni guarda nada en Supabase.
// index.html lo carga solo al abrir la pantalla. Usa sus ayudas: $, esc, rpc, dv, addD, pad, toast.
{
  const W = 1080,
    H = 1920,
    DUR = 8, // segundos del video
    FPS = 30,
    // Zona de los textos: entre el logo y las olas
    Y0 = 450,
    Y1 = 1570,
    FUENTE = "Roboto, system-ui, sans-serif";

  // Horario normal: día (0 = domingo) → [abre, cierra] en minutos.
  // Es el mismo "H" de la página de clientes (info.html): si cambia allá, cámbialo aquí.
  const HORARIO = {
    0: [660, 1350],
    1: [780, 1320],
    2: [780, 1320],
    3: [780, 1320],
    4: [780, 1320],
    5: [780, 1380],
    6: [780, 1380],
  };

  // Lo que se está escribiendo. Se conserva si se sale de la pantalla y se vuelve.
  let ST = null,
    EVS = [], // eventos privados próximos
    cv = null, // canvas visible (es el mismo que se graba)
    cx = null,
    B = [], // bloques ya dibujados, listos para animar
    fondo = null,
    logo = null,
    t0 = 0,
    raf = 0,
    GR = null, // grabación en curso
    VID = null, // { file, url, mp4 }
    listos = null;

  const nuevo = () => {
    const h = dv(new Date());
    return {
      tipo: "abierto",
      titulo: "¡Hoy abrimos!",
      sec: "Ven a disfrutar de nuestra piscina climatizada",
      fecha: h,
      desde: "",
      hasta: "",
      frase: "¡Te esperamos!",
      ctitulo: "Estaremos cerrados",
      c1: h,
      dos: false,
      c2: dv(addD(new Date(), 1)),
      cmsg: "¡Nos vemos pronto!",
      fuegos: false,
    };
  };

  // ---------- Fechas y horas ----------
  const mins = (t) => {
      const x = /^(\d{1,2}):(\d{2})/.exec(t || "");
      return x ? +x[1] * 60 + +x[2] : null;
    },
    hhmm = (m) => pad(Math.floor(m / 60) % 24) + ":" + pad(m % 60),
    dia = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(f || "") ? new Date(f + "T12:00") : null),
    may = (s) => s.charAt(0).toUpperCase() + s.slice(1),
    parte = (d, o) => may(d.toLocaleDateString("es-CO", o)),
    fechaLarga = (f) => {
      const d = dia(f);
      return d
        ? parte(d, { weekday: "long" }) + " " + d.getDate() + " de " + d.toLocaleDateString("es-CO", { month: "long" })
        : "Elige la fecha";
    },
    hora = (t) => {
      const m = mins(t);
      if (m == null) return { h: "--:--", ap: "", art: "las" };
      const h = Math.floor(m / 60);
      return {
        h: (h % 12 || 12) + ":" + pad(m % 60),
        ap: h >= 12 ? "p. m." : "a. m.",
        art: h % 12 === 1 ? "la" : "las", // "Desde la 1:00", "Desde las 2:00"
      };
    };

  // Horario del día. Con evento privado se atiende cuando termina el último,
  // igual que en la página de clientes (ratos de menos de 1 hora no cuentan).
  const sugerido = (f) => {
    const d = dia(f);
    if (!d) return { nota: "" };
    let [a, b] = HORARIO[d.getDay()],
      fin = 0;
    const ev = EVS.filter((e) => String(e.fecha).slice(0, 10) === f);
    ev.forEach((e) => {
      const i = mins(e.hora),
        j = mins(e.hora_fin);
      fin = Math.max(fin, i == null || j == null || j <= i ? 1440 : j);
    });
    if (ev.length && b - Math.max(a, fin) < 60)
      return {
        a,
        b,
        ojo: true,
        nota: "Ese día hay un evento privado y no queda horario para el público. Revisa si debes usar la plantilla Cerrado.",
      };
    if (ev.length)
      return {
        a: Math.max(a, fin),
        b,
        ojo: true,
        nota: "Ese día hay un evento privado: se propone abrir cuando termina. Revisa las horas.",
      };
    return {
      a,
      b,
      nota:
        d.getDay() === 2
          ? "Horario normal del martes. Recuerda que en temporada escolar los martes se cierra."
          : "Horario normal de ese día. Si lo cambias aquí, solo cambia en el video.",
    };
  };
  const ponerHoras = () => {
    const s = sugerido(ST.fecha);
    if (s.a != null) {
      ST.desde = hhmm(s.a);
      ST.hasta = hhmm(s.b);
    }
  };

  // ---------- Dibujo ----------
  const lienzo = (w, h) => {
      const c = document.createElement("canvas");
      c.width = Math.ceil(w);
      c.height = Math.ceil(h);
      return c;
    },
    medidor = lienzo(1, 1).getContext("2d"),
    letra = (peso, px) => peso + " " + px + "px " + FUENTE,
    caja = (c, x, y, w, h, r) => {
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + h, r);
      c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r);
      c.arcTo(x, y, x + w, y, r);
      c.closePath();
    };

  // Reparte el texto en renglones. Devuelve null si una palabra no cabe y no se permite partirla.
  const renglones = (txt, w, partir) => {
    const L = [];
    let r = "";
    for (let p of txt.split(" ")) {
      const j = r ? r + " " + p : p;
      if (medidor.measureText(j).width <= w) {
        r = j;
        continue;
      }
      if (r) L.push(r);
      r = "";
      if (medidor.measureText(p).width > w) {
        if (!partir) return null;
        for (const ch of Array.from(p)) {
          if (r && medidor.measureText(r + ch).width > w) {
            L.push(r);
            r = "";
          }
          r += ch;
        }
      } else r = p;
    }
    if (r) L.push(r);
    return L;
  };
  // Achica la letra hasta que el texto quepa en w × h
  const ajustar = (txt, w, h, max, min, peso) => {
    for (const partir of [false, true])
      for (let px = max; px >= (partir ? 16 : min); px -= 2) {
        medidor.font = letra(peso, px);
        const L = renglones(txt, w, partir);
        if (L && L.length * px * 1.16 <= h) return { L, px };
      }
    return { L: [txt], px: 16 };
  };
  const M = 60; // margen de cada pieza para que la sombra no se corte
  const texto = (txt, o) => {
    txt = (txt || "").replace(/\s+/g, " ").trim();
    if (!txt) return null;
    const { L, px } = ajustar(txt, o.w || 920, o.h, o.max, o.min, o.peso),
      al = px * 1.16,
      c = lienzo(W, L.length * al + 2 * M),
      g = c.getContext("2d");
    g.font = letra(o.peso, px);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = o.color;
    g.shadowColor = "rgba(0,0,0,.45)";
    g.shadowBlur = 18;
    g.shadowOffsetY = 5;
    L.forEach((l, i) => g.fillText(l, W / 2, M + al * (i + 0.5)));
    return { c, w: W, h: L.length * al, x: 0, mov: "sube" };
  };
  const tarjeta = (w, h, c1, c2, lin) => {
    const c = lienzo(w + 2 * M, h + 2 * M),
      g = c.getContext("2d"),
      d = g.createLinearGradient(M, M, M + w * 0.4, M + h);
    d.addColorStop(0, c1);
    d.addColorStop(1, c2);
    g.save();
    g.shadowColor = "rgba(0,0,0,.5)";
    g.shadowBlur = 40;
    g.shadowOffsetY = 16;
    g.fillStyle = d;
    caja(g, M, M, w, h, 48);
    g.fill();
    g.restore();
    g.strokeStyle = "rgba(255,255,255,.28)";
    g.lineWidth = 3;
    caja(g, M + 1.5, M + 1.5, w - 3, h - 3, 46);
    g.stroke();
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    lin.forEach(([t, y, px, peso]) => {
      const a = ajustar(t, w - 56, px * 1.2, px, 16, peso);
      g.font = letra(peso, a.px);
      g.fillText(a.L[0], M + w / 2, M + y);
    });
    return { c, w, h, mov: "rebota" };
  };
  const pastilla = (txt) => {
    const { px } = ajustar(txt, 780, 62, 50, 24, 700);
    medidor.font = letra(700, px);
    const w = medidor.measureText(txt).width + 150,
      h = 92,
      c = lienzo(w + 2 * M, h + 2 * M),
      g = c.getContext("2d");
    g.fillStyle = "rgba(255,255,255,.12)";
    g.strokeStyle = "rgba(255,255,255,.3)";
    g.lineWidth = 2;
    caja(g, M, M, w, h, h / 2);
    g.fill();
    g.stroke();
    g.font = letra(700, px);
    g.fillStyle = "#fff";
    g.textBaseline = "middle";
    g.fillText(txt, M + 100, M + h / 2 + 2);
    return { c, w, h, x: (W - w) / 2, mov: "sube", punto: true };
  };
  const hacerFondo = () => {
    const c = lienzo(W, H),
      g = c.getContext("2d"),
      luz = (x, y, r, col) => {
        const d = g.createRadialGradient(x, y, 0, x, y, r);
        d.addColorStop(0, col);
        d.addColorStop(1, col + "00");
        g.fillStyle = d;
        g.fillRect(0, 0, W, H);
      };
    g.fillStyle = "#050b22";
    g.fillRect(0, 0, W, H);
    luz(140, 180, 1050, "#1f3a8a");
    luz(1000, 1450, 1100, "#0b3b66");
    return c;
  };
  const hacerLogo = (img) => {
    const n = 200,
      c = lienzo(W, 330 + M),
      g = c.getContext("2d"),
      x = (W - n) / 2;
    g.save();
    g.shadowColor = "rgba(0,0,0,.5)";
    g.shadowBlur = 36;
    g.shadowOffsetY = 12;
    g.fillStyle = "#0090cf";
    caja(g, x, 40, n, n, 48);
    g.fill();
    g.restore();
    g.save();
    caja(g, x, 40, n, n, 48);
    g.clip();
    if (img) g.drawImage(img, x, 40, n, n);
    g.restore();
    g.font = letra(800, 54);
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("Pool Bahía", W / 2, 290);
    return c;
  };

  // Arma las piezas de la plantilla y las centra entre el logo y las olas
  const armar = () => {
    const F = []; // filas: [piezas, espacio antes, segundo en que entra]
    const fila = (p, esp, t) => {
      p = (Array.isArray(p) ? p : [p]).filter(Boolean);
      if (p.length) F.push({ p, esp: F.length ? esp : 0, t, h: Math.max(...p.map((x) => x.h)) });
    };
    if (ST.tipo === "abierto") {
      const a = hora(ST.desde),
        b = hora(ST.hasta),
        lin = (t, o) => [
          [t, 62, 46, 500],
          [o.h, 158, 140, 900],
          [o.ap, 250, 52, 700],
        ];
      fila(texto(ST.titulo, { h: 250, max: 128, min: 64, peso: 900, color: "#fff" }), 0, 0.3);
      fila(texto(ST.sec, { h: 170, max: 54, min: 34, peso: 400, color: "#d5e1ff" }), 24, 0.6);
      fila(pastilla(fechaLarga(ST.fecha)), 36, 0.9);
      const c1 = tarjeta(440, 300, "#2f6fe8", "#1d4ed8", lin("Desde " + a.art, a)),
        c2 = tarjeta(440, 300, "#16883f", "#146c35", lin("Hasta " + b.art, b));
      c1.x = 80;
      c2.x = 560;
      c2.mas = 0.25;
      fila([c1, c2], 40, 1.3);
      fila(texto(ST.frase, { h: 130, max: 72, min: 40, peso: 800, color: "#fff" }), 44, 2);
    } else {
      fila(texto(ST.ctitulo, { h: 260, max: 124, min: 60, peso: 900, color: "#fff" }), 0, 0.3);
      const D = [ST.c1].concat(ST.dos && ST.c2 ? [ST.c2] : []).sort(),
        w = D.length > 1 ? 440 : 520;
      fila(
        D.map((f, i) => {
          const d = dia(f),
            c = tarjeta(w, 470, "#dc3535", "#b91c1c", [
              [d ? parte(d, { weekday: "long" }) : "Día", 82, 62, 700],
              [d ? String(d.getDate()) : "--", 240, 240, 900],
              [d ? parte(d, { month: "long" }) : "Mes", 392, 62, 700],
            ]);
          c.x = D.length > 1 ? 80 + i * 480 : (W - w) / 2;
          c.mas = i * 0.25;
          return c;
        }),
        56,
        0.8,
      );
      fila(texto(ST.cmsg, { h: 220, max: 84, min: 44, peso: 800, color: "#ffc04d" }), 60, 1.5);
    }
    const alto = F.reduce((s, f) => s + f.h + f.esp, 0);
    let y = Y0 + Math.max(0, (Y1 - Y0 - alto) / 2);
    B = [];
    F.forEach((f) => {
      y += f.esp;
      f.p.forEach((p) => B.push(Object.assign(p, { y, t: f.t + (p.mas || 0) })));
      y += f.h;
    });
  };

  const lim = (x) => Math.max(0, Math.min(1, x)),
    suave = (x) => 1 - Math.pow(1 - x, 3),
    rebote = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -9 * x) * Math.cos(x * 11)),
    COL = ["#ffc04d", "#ff6b6b", "#5bc8ff", "#7df0a5", "#ffffff"];

  const fuegos = (t) => {
    // Siempre salen igual, así el video se ve como la vista previa
    const P = [
      [230, 520, 0.6, 250],
      [860, 430, 1.3, 270],
      [540, 700, 2.1, 300],
      [170, 1180, 2.8, 230],
      [910, 1130, 3.4, 250],
    ];
    cx.save();
    cx.globalCompositeOperation = "lighter";
    P.forEach(([x, y, ini, R], k) => {
      if (t < ini) return;
      const p = ((t - ini) % 4) / 1.7;
      if (p >= 1) return;
      const n = 40,
        ab = suave(p);
      cx.fillStyle = COL[(k + Math.floor((t - ini) / 4)) % COL.length];
      cx.globalAlpha = (1 - p) * 0.95;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2,
          r = R * ab * (i % 2 ? 1 : 0.62);
        for (let q = 0; q < 3; q++) {
          const s = r * (1 - q * 0.07);
          cx.beginPath();
          cx.arc(x + Math.cos(a) * s, y + Math.sin(a) * s + 130 * p * p, (7 - q * 2) * (1 - p * 0.5), 0, 7);
          cx.fill();
        }
      }
    });
    cx.restore();
  };

  const olas = (t) =>
    [
      [1640, 34, 1.6, 1, 0.35],
      [1700, 30, 2.1, -1, 0.6],
      [1765, 26, 1.3, 1, 1],
    ].forEach(([y, a, n, s, al]) => {
      cx.globalAlpha = al;
      cx.fillStyle = "#0090cf";
      cx.beginPath();
      cx.moveTo(0, H);
      for (let x = 0; x <= W; x += 20)
        cx.lineTo(
          x,
          y + Math.sin((x / W) * Math.PI * 2 * n + s * t * 1.57) * a + Math.sin((x / W) * 12 - s * t * 0.785) * a * 0.3,
        );
      cx.lineTo(W, H);
      cx.fill();
      cx.globalAlpha = 1;
    });

  const cuadro = (t) => {
    cx.globalAlpha = 1;
    cx.drawImage(fondo, 0, 0);
    if (ST.tipo === "cerrado" && ST.fuegos) fuegos(t);
    olas(t);
    cx.drawImage(logo, 0, 90 + Math.sin(t * 1.57) * 14);
    B.forEach((b) => {
      const p = lim((t - b.t) / (b.mov === "rebota" ? 1 : 0.7));
      if (p <= 0) return;
      cx.globalAlpha = b.mov === "rebota" ? lim(p * 5) : suave(p);
      if (b.mov === "rebota") {
        const e = 0.4 + 0.6 * rebote(p);
        cx.save();
        cx.translate(b.x + b.w / 2, b.y + b.h / 2);
        cx.scale(e, e);
        cx.drawImage(b.c, -b.w / 2 - M, -b.h / 2 - M);
        cx.restore();
      } else {
        const dy = (1 - suave(p)) * 90,
          mx = b.punto ? M : 0;
        cx.drawImage(b.c, b.x - mx, b.y - M + dy);
        if (b.punto) {
          // Punto verde titilando
          const k = 0.5 + 0.5 * Math.cos(t * Math.PI * 2),
            x = b.x + 58,
            y = b.y + b.h / 2 + dy,
            g = cx.globalAlpha;
          cx.fillStyle = "#2ee66b";
          cx.globalAlpha = g * 0.3 * k;
          cx.beginPath();
          cx.arc(x, y, 26, 0, 7);
          cx.fill();
          cx.globalAlpha = g * (0.25 + 0.75 * k);
          cx.beginPath();
          cx.arc(x, y, 15, 0, 7);
          cx.fill();
        }
      }
      cx.globalAlpha = 1;
    });
  };

  const animar = () => {
    cancelAnimationFrame(raf);
    const paso = () => {
      // Al salir de la pantalla se detiene todo
      if (!cv || !cv.isConnected) return cancelar();
      const t = (performance.now() - t0) / 1000;
      cuadro(GR ? Math.min(t, DUR) : t);
      if (GR) {
        GR.n++;
        const b = $("#esg");
        if (b) b.textContent = "Grabando… " + Math.max(0, Math.ceil(DUR - t));
        if (t >= DUR) GR.fin();
      }
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
  };

  // ---------- Grabación ----------
  const formato = () => {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
    const ok = (l) => l.find((x) => MediaRecorder.isTypeSupported(x)),
      mp4 = ok([
        "video/mp4;codecs=avc1.640028",
        "video/mp4;codecs=avc1.4D0028",
        "video/mp4;codecs=avc1.42E028",
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4;codecs=avc1",
        "video/mp4;codecs=h264",
        "video/mp4",
      ]);
    if (mp4) return { mime: mp4, mp4: true };
    const w = ok(["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]);
    return w ? { mime: w, mp4: false } : null;
  };
  // "video/mp4" también puede traer otro códec: se mira dentro del archivo si es H.264
  const esH264 = async (bl) => {
    const u = new Uint8Array(await bl.arrayBuffer());
    for (let i = 0; i < u.length - 3; i++)
      if (u[i] === 97 && u[i + 1] === 118 && u[i + 2] === 99 && (u[i + 3] === 49 || u[i + 3] === 51)) return true;
    return false;
  };
  const borrarVideo = () => {
    if (VID) URL.revokeObjectURL(VID.url);
    VID = null;
    const r = $("#esr");
    if (r) r.innerHTML = "";
  };
  const cancelar = (msg) => {
    if (!GR) return;
    const g = GR;
    GR = null;
    g.cerrar();
    try {
      g.rec.stop();
    } catch (e) {}
    libre();
    if (msg) toast(msg, 1);
  };
  const libre = () => {
    const f = $("#esf"),
      b = $("#esg"),
      r = $("#esv");
    if (f) f.disabled = false;
    if (r) r.disabled = false;
    if (b) {
      b.disabled = false;
      b.textContent = "Grabar video";
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelar("La grabación se canceló porque saliste de la app. Vuelve a grabar.");
  });

  const falta = () => {
    if (ST.tipo === "abierto") {
      if (!dia(ST.fecha)) return "Elige la fecha";
      if (mins(ST.desde) == null || mins(ST.hasta) == null) return "Escribe las dos horas";
      if (ST.desde === ST.hasta) return "Las dos horas son iguales";
    } else {
      if (!dia(ST.c1) || (ST.dos && !dia(ST.c2))) return "Elige la fecha";
      if (ST.dos && ST.c1 === ST.c2) return "Las dos fechas son iguales";
    }
    return "";
  };

  const grabar = async () => {
    if (GR) return;
    const e = falta(),
      f = formato();
    if (e) return toast(e, 1);
    if (!f) return toast("Este navegador no permite grabar video", 1);
    borrarVideo();
    let st, rec;
    try {
      st = cv.captureStream(FPS);
      rec = new MediaRecorder(st, { mimeType: f.mime, videoBitsPerSecond: 8000000 });
    } catch (x) {
      return toast("No se pudo iniciar la grabación en este celular", 1);
    }
    const partes = [];
    let bloqueo = null;
    const g = (GR = {
      rec,
      n: 0,
      cerrar: () => {
        clearTimeout(g.max);
        st.getTracks().forEach((x) => x.stop());
        if (bloqueo) bloqueo.release().catch(() => {});
        bloqueo = null;
      },
      fin: () => {
        if (GR !== g) return;
        GR = null;
        $("#esg").textContent = "Preparando…";
        rec.stop();
      },
    });
    rec.ondataavailable = (x) => x.data && x.data.size && partes.push(x.data);
    rec.onerror = () => GR === g && cancelar("La grabación falló. Inténtalo otra vez.");
    rec.onstop = async () => {
      if (GR === g) return cancelar("El celular detuvo la grabación. Inténtalo otra vez.");
      if (g.roto) return;
      g.cerrar();
      if (!cv || !cv.isConnected) return;
      const mp4c = /mp4/.test(rec.mimeType || f.mime),
        tipo = mp4c ? "video/mp4" : "video/webm",
        bl = new Blob(partes, { type: tipo });
      if (!bl.size) {
        libre();
        return toast("El video salió vacío. Inténtalo otra vez.", 1);
      }
      const h264 = mp4c && (await esH264(bl)),
        nom = "pool-bahia-" + ST.tipo + "-" + (ST.tipo === "abierto" ? ST.fecha : ST.c1) + (mp4c ? ".mp4" : ".webm");
      VID = {
        file: new File([bl], nom, { type: tipo }),
        url: URL.createObjectURL(bl),
        bien: h264,
        lento: g.n < DUR * 15,
      };
      libre();
      resultado();
    };
    // Si se cancela, no se arma ningún video
    const cerrar0 = g.cerrar;
    g.cerrar = () => {
      if (rec.state !== "inactive") g.roto = true;
      cerrar0();
    };
    $("#esf").disabled = $("#esg").disabled = $("#esv").disabled = true;
    try {
      navigator.wakeLock &&
        navigator.wakeLock.request("screen").then(
          (x) => (GR === g ? (bloqueo = x) : x.release()),
          () => {},
        );
    } catch (x) {}
    cuadro(0);
    try {
      rec.start();
    } catch (x) {
      return cancelar("No se pudo iniciar la grabación en este celular");
    }
    t0 = performance.now();
    g.max = setTimeout(() => GR === g && cancelar("La grabación se demoró demasiado. Inténtalo otra vez."), 15000);
  };

  const puedeCompartir = () => {
    try {
      return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [VID.file] }));
    } catch (e) {
      return false;
    }
  };
  const avisoFormato =
    "Este navegador no graba en MP4 (H.264), y es posible que WhatsApp o Instagram no acepten el video. Prueba con Chrome o Safari actualizados. Si sigue igual, la solución es convertirlo en un servidor, que todavía no está instalado.";
  const resultado = () => {
    const r = $("#esr");
    if (!r || !VID) return;
    const c = puedeCompartir();
    r.innerHTML = `<div class=card><b>Video listo</b> <span class=mu>· ${(VID.file.size / 1048576).toFixed(1)} MB</span>
${VID.bien ? "" : `<p class=esa>${avisoFormato}</p>`}${VID.lento ? "<p class=esa>El celular iba lento y el video puede verse entrecortado. Cierra otras apps y vuelve a grabar.</p>" : ""}
<video id=esp controls playsinline muted loop></video>
${c ? "<button class=xl id=esc>Compartir</button>" : "<p class=mu>Este navegador no permite compartir el archivo directamente: descárgalo y súbelo desde WhatsApp o Instagram.</p>"}
<button class=xl id=esd>Descargar</button></div>`;
    $("#esp").src = VID.url;
    if (c)
      $("#esc").onclick = async () => {
        try {
          await navigator.share({ files: [VID.file] });
        } catch (e) {
          if (e.name !== "AbortError") toast("No se pudo compartir. Usa Descargar.", 1);
        }
      };
    $("#esd").onclick = () => {
      const a = document.createElement("a");
      a.href = VID.url;
      a.download = VID.file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };
    r.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // ---------- Formulario ----------
  const campos = () => {
    const T = (k, l, n) =>
        `<label>${l}<textarea data-k=${k} rows=2 maxlength=${n}>${esc(ST[k])}</textarea></label>`,
      I = (k, l, t) => `<label>${l}<input data-k=${k} type=${t} value="${esc(ST[k])}"></label>`,
      C = (k, l) => `<label><input data-k=${k} type=checkbox ${ST[k] ? "checked" : ""}>${l}</label>`;
    return ST.tipo === "abierto"
      ? `${T("titulo", "Título", 60)}${T("sec", "Texto secundario", 140)}${I("fecha", "Fecha", "date")}<div class=row>${I("desde", "Desde", "time")}${I("hasta", "Hasta", "time")}</div><p id=esn></p>${T("frase", "Frase final", 80)}`
      : `${T("ctitulo", "Título", 60)}${I("c1", "Día cerrado", "date")}${C("dos", "Agregar otro día")}${ST.dos ? I("c2", "Segundo día", "date") : ""}${T("cmsg", "Mensaje final", 100)}${C("fuegos", "Fuegos artificiales")}`;
  };
  const nota = () => {
    const n = $("#esn");
    if (!n) return;
    const s = sugerido(ST.fecha);
    n.className = s.ojo ? "esa" : "mu";
    n.textContent = s.nota;
  };
  const pintarForm = () => {
    $("#esf").innerHTML = campos();
    document.querySelectorAll("#est [data-t]").forEach((b) => {
      b.classList.toggle("on", b.dataset.t === ST.tipo);
      b.setAttribute("aria-pressed", b.dataset.t === ST.tipo);
    });
    nota();
  };
  const cambio = (e) => {
    const k = e.target.dataset.k;
    if (!k || GR) return;
    ST[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (k === "fecha") {
      ponerHoras();
      $("#esf [data-k=desde]").value = ST.desde;
      $("#esf [data-k=hasta]").value = ST.hasta;
      nota();
    }
    if (k === "dos") pintarForm();
    borrarVideo(); // el video anterior ya no coincide con el formulario
    armar();
  };

  const recursos = () =>
    (listos =
      listos ||
      (async () => {
        const f = new FontFace("Roboto", "url(roboto.woff2)", { weight: "400 900" });
        try {
          document.fonts.add(await f.load());
        } catch (e) {
          toast("No cargó la letra Roboto; se usa la del celular", 1);
        }
        const img = new Image();
        img.src = "icon-512.png";
        const ok = await img.decode().then(
          () => true,
          () => false,
        );
        fondo = hacerFondo();
        logo = hacerLogo(ok ? img : null);
      })());

  // Entrada desde index.html
  window.estadoPantalla = async (m) => {
    // Si la app se refresca sola (cola sin conexión), no se pierde lo que se está haciendo
    if (cv && cv.isConnected && m.contains(cv)) return;
    const h = new Date();
    let r;
    // El servidor confirma que es administrador: solo a él le entrega los precios de eventos
    r = await rpc("eventos_listar", { p_token: S.token, p_desde: dv(h), p_hasta: dv(addD(h, 400)) });
    if (tab !== "estado") return;
    if (LASTC || !r || !r.precios) {
      m.innerHTML = `<div class=card><b>Crear estado</b><p class=mu>${LASTC ? "Necesitas internet para abrir esta pantalla." : "Solo el administrador puede crear estados."}</p></div>`;
      return;
    }
    EVS = r.eventos || [];
    await recursos();
    if (tab !== "estado") return;
    if (!ST) {
      ST = nuevo();
      ponerHoras();
    }
    VID && URL.revokeObjectURL(VID.url);
    VID = null;
    const f = formato();
    m.innerHTML = `<div id=est><style>
#est .esb{position:sticky;top:calc(70px + env(safe-area-inset-top));z-index:4;display:flex;gap:14px;align-items:center;background:#0d1a44}
#est canvas{height:min(32vh,360px);aspect-ratio:9/16;border-radius:14px;display:block;flex:none}
#est .esb>div{flex:1;min-width:0}
#est .esb button{width:100%;margin-top:8px}
#est fieldset{border:0;padding:0;margin:0;min-width:0}
#est .row label{min-width:0}
#est .esa{color:#ffd9a8;background:rgba(255,159,67,.14);border:1px solid rgba(255,159,67,.5);border-radius:12px;padding:8px 12px;font-size:14px}
#est video{display:block;width:min(100%,260px);margin:12px auto;border-radius:14px;background:#000}
#est #esr{scroll-margin-top:calc(min(32vh,360px) + 125px)}
</style>
<div class=nm style="margin:2px 0 10px">Crear estado</div>
<div class=seg><button data-t=abierto>Abierto</button><button data-t=cerrado>Cerrado</button></div>
<div class="card esb"><canvas id=esl width=${W} height=${H} role=img aria-label="Vista previa del video"></canvas><div><b>Vista previa</b><div class=mu>Video de ${DUR} segundos, sin sonido.</div><button id=esg>Grabar video</button><button class=g id=esv>Ver desde el inicio</button></div></div>
${f && f.mp4 ? "" : `<p class=esa>${f ? avisoFormato : "Este navegador no permite grabar video. Abre la app en Chrome o Safari actualizados."}</p>`}
<div class=card><fieldset id=esf></fieldset></div><div id=esr></div></div>`;
    cv = $("#esl");
    cx = cv.getContext("2d", { alpha: false });
    pintarForm();
    armar();
    $("#esf").oninput = cambio;
    $("#esg").disabled = !f;
    $("#esg").onclick = grabar;
    $("#esv").onclick = () => (t0 = performance.now());
    document.querySelectorAll("#est [data-t]").forEach(
      (b) =>
        (b.onclick = () => {
          if (GR || ST.tipo === b.dataset.t) return;
          ST.tipo = b.dataset.t;
          borrarVideo();
          pintarForm();
          armar();
          t0 = performance.now();
        }),
    );
    t0 = performance.now();
    animar();
  };
}

// Money Plus v.4 - Enhanced Slip Studio
// Shows BOTH Paid & Unpaid sessions so parents see full attendance dates, while totaling ONLY Unpaid amount!
// iPadOS / iOS WebKit Safe: Uses explicit left-aligned positioning with DOM-verified text measurement
// to bypass Safari Canvas2D textAlign='right'/'center' bug with Thai script (U+0E00-U+0E7F, including ฿).

window.SlipService = {
  currentStudentName: null,
  currentMode: 'active-months', // 'active-months' | 'unpaid-only' | 'recent-12'
  showBankInfo: false,
  currentBlob: null,
  currentFile: null,
  currentDataUrl: null,
  summaryBlob: null,
  summaryFile: null,
  summaryDataUrl: null,
  _measureSpan: null,

  measureTextExact: function(ctx, text, fontStr) {
    ctx.font = fontStr;
    const m = ctx.measureText(text);
    const canvasW = (m && typeof m.width === 'number' && isFinite(m.width)) ? m.width : 0;

    // Cross-check with hidden DOM span (immune to iPadOS/iOS Safari Canvas Thai ComplexText width/align bug)
    let domW = 0;
    try {
      if (!this._measureSpan && document.body) {
        const sp = document.createElement('span');
        sp.style.cssText = 'position:fixed;top:-9999px;left:-9999px;visibility:hidden;pointer-events:none;white-space:pre;padding:0;margin:0;border:0;line-height:normal;letter-spacing:normal;';
        document.body.appendChild(sp);
        this._measureSpan = sp;
      }
      if (this._measureSpan) {
        this._measureSpan.style.font = fontStr;
        this._measureSpan.textContent = text;
        domW = this._measureSpan.getBoundingClientRect().width || 0;
      }
    } catch (e) {
      domW = 0;
    }

    // Prefer DOM measurement when available (always accurate for Thai + Emoji on iPadOS), fallback to Canvas
    if (domW > 0) {
      return Math.max(domW, canvasW);
    }
    return canvasW;
  },

  drawLeft: function(ctx, text, fontStr, x, y) {
    ctx.font = fontStr;
    ctx.textAlign = 'left';
    ctx.fillText(text, x, y);
  },

  drawRight: function(ctx, text, fontStr, rightX, y) {
    ctx.font = fontStr;
    ctx.textAlign = 'left';
    const w = this.measureTextExact(ctx, text, fontStr);
    ctx.fillText(text, Math.round((rightX - w) * 10) / 10, y);
  },

  drawCenter: function(ctx, text, fontStr, centerX, y) {
    ctx.font = fontStr;
    ctx.textAlign = 'left';
    const w = this.measureTextExact(ctx, text, fontStr);
    ctx.fillText(text, Math.round((centerX - (w / 2)) * 10) / 10, y);
  },

  getSlipTransactions: function(studentName, allTransactions, mode) {
    const stuTxs = (allTransactions || [])
      .filter(t => t.studentName === studentName && t.status !== 'ยกยอด')
      .slice()
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const unpaidTxs = stuTxs.filter(t => t.status === 'ค้างจ่าย');

    if (mode === 'unpaid-only') {
      return unpaidTxs;
    }

    if (mode === 'recent-12') {
      const recent = stuTxs.slice(-12);
      const recentIds = new Set(recent.map(t => t.id));
      const missingUnpaid = unpaidTxs.filter(t => !recentIds.has(t.id));
      return [...missingUnpaid, ...recent].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    }

    // Default: 'active-months' -> All transactions (Paid + Unpaid) in any YYYY-MM that has an unpaid transaction
    const unpaidMonths = new Set(unpaidTxs.map(t => (t.date || '').slice(0, 7)).filter(Boolean));
    if (unpaidMonths.size === 0 && stuTxs.length > 0) {
      const latestMonth = (stuTxs[stuTxs.length - 1].date || '').slice(0, 7);
      if (latestMonth) unpaidMonths.add(latestMonth);
    }

    return stuTxs.filter(t => {
      const ym = (t.date || '').slice(0, 7);
      return unpaidMonths.has(ym) || t.status === 'ค้างจ่าย';
    });
  },

  renderCanvas: function(params) {
    const {
      canvas,
      previewImg,
      student,
      allTransactions,
      mode = 'active-months',
      paymentSettings = {},
      showBankInfo = false
    } = params;

    if (!canvas || !student) return;

    const displayTxs = this.getSlipTransactions(student.name, allTransactions, mode);
    const paidTxs = displayTxs.filter(t => t.status === 'จ่ายแล้ว');
    const unpaidTxs = displayTxs.filter(t => t.status === 'ค้างจ่าย');

    const paidSum = paidTxs.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const unpaidSum = unpaidTxs.reduce((s, c) => s + (Number(c.amount) || 0), 0);

    const scale = 2; // Retina 2x
    const width = 400;
    const paddingX = 16;
    const innerWidth = width - (paddingX * 2); // 368
    const rightEdge = width - paddingX;        // 384
    const rowHeight = 28;
    const tableHeight = 30 + (displayTxs.length * rowHeight);
    const bankBoxHeight = (showBankInfo && (paymentSettings.accountNumber || paymentSettings.promptPay)) ? 58 : 0;
    const height = 102 + 80 + tableHeight + 76 + bankBoxHeight + 44 + 12;

    canvas.width = width * scale;
    canvas.height = height * scale;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    function roundRect(x, y, w, h, radius, fill, stroke, strokeColor = '#e2e8f0', fillColor = '#ffffff') {
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fillColor;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 1. Base Card Background
    roundRect(0, 0, width, height, 16, true, true, '#cbd5e1', '#ffffff');

    // 2. Header Banner
    const headerGrad = ctx.createLinearGradient(0, 0, width, 96);
    headerGrad.addColorStop(0, '#064e3b');
    headerGrad.addColorStop(1, '#0f766e');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(width - 16, 0);
    ctx.quadraticCurveTo(width, 0, width, 16);
    ctx.lineTo(width, 92);
    ctx.lineTo(0, 92);
    ctx.lineTo(0, 16);
    ctx.quadraticCurveTo(0, 0, 16, 0);
    ctx.closePath();
    ctx.fillStyle = headerGrad;
    ctx.fill();
    ctx.restore();

    // Logo Badge
    roundRect(16, 16, 38, 38, 10, true, false, null, '#ffffff');
    ctx.fillStyle = '#059669';
    ctx.textBaseline = 'middle';
    this.drawCenter(ctx, 'M+', '700 17px "Prompt", sans-serif', 35, 36);
    ctx.textBaseline = 'alphabetic';

    // Header Text
    ctx.fillStyle = '#a7f3d0';
    this.drawLeft(ctx, 'MONEY PLUS ACADEMY · สรุปประวัติการเรียน', '600 10px "Prompt", sans-serif', 64, 28);

    ctx.fillStyle = '#ffffff';
    this.drawLeft(ctx, 'ใบแจ้งยอดและประวัติวันที่มาเรียน', '700 16px "Prompt", sans-serif', 64, 49);

    const now = new Date();
    const thaiMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const dateStr = `ข้อมูล ณ วันที่: ${now.getDate()} ${thaiMonths[now.getMonth()]} ${now.getFullYear() + 543}`;
    ctx.fillStyle = '#d1fae5';
    this.drawLeft(ctx, dateStr, '400 10px "Prompt", sans-serif', 64, 67);

    let curY = 104;

    // 3. Student Info & Session Count Card
    roundRect(paddingX, curY, innerWidth, 70, 10, true, true, '#e2e8f0', '#f8fafc');

    ctx.fillStyle = '#0f172a';
    this.drawLeft(ctx, `นักเรียน: ${student.name}`, '700 15px "Prompt", sans-serif', paddingX + 12, curY + 25);

    // Grade Tag (Centered using exact measurement)
    const gradeTagW = 72;
    const gradeTagX = rightEdge - 10 - gradeTagW;
    roundRect(gradeTagX, curY + 9, gradeTagW, 21, 6, true, true, '#bbf7d0', '#f0fdf4');
    ctx.fillStyle = '#166534';
    this.drawCenter(ctx, `ชั้น: ${student.grade || '-'}`, '700 10.5px "Prompt", sans-serif', gradeTagX + (gradeTagW / 2), curY + 23);

    // Attendance breakdown row
    ctx.fillStyle = '#475569';
    this.drawLeft(ctx, `รวม: ${displayTxs.length} คาบ`, '500 11px "Prompt", sans-serif', paddingX + 12, curY + 51);

    ctx.fillStyle = '#15803d';
    this.drawCenter(ctx, `✓ จ่ายแล้ว: ${paidTxs.length} คาบ`, '700 11px "Prompt", sans-serif', width / 2, curY + 51);

    ctx.fillStyle = '#b45309';
    this.drawRight(ctx, `⏳ ค้างชำระ: ${unpaidTxs.length} คาบ`, '700 11px "Prompt", sans-serif', rightEdge - 12, curY + 51);

    curY += 80;

    // 4. Table Header
    const colNumX = paddingX + 8;
    const colDateX = paddingX + 28;
    const colGrpX = paddingX + 106;
    const pillX = paddingX + 196;
    const pillW = 72;
    const pillCenterX = pillX + (pillW / 2);
    const colAmtRightX = rightEdge - 12;

    roundRect(paddingX, curY, innerWidth, 26, 6, true, false, null, '#f1f5f9');
    ctx.fillStyle = '#475569';
    this.drawLeft(ctx, '#', '700 10.5px "Prompt", sans-serif', colNumX, curY + 17);
    this.drawLeft(ctx, 'วันที่เรียน', '700 10.5px "Prompt", sans-serif', colDateX, curY + 17);
    this.drawLeft(ctx, 'รอบ/กลุ่ม', '700 10.5px "Prompt", sans-serif', colGrpX, curY + 17);
    this.drawCenter(ctx, 'สถานะ', '700 10.5px "Prompt", sans-serif', pillCenterX, curY + 17);
    this.drawRight(ctx, 'ค่าเรียน', '700 10.5px "Prompt", sans-serif', colAmtRightX, curY + 17);

    curY += 28;

    // 5. Table Rows (Both Paid and Unpaid)
    displayTxs.forEach((tx, idx) => {
      const isPaid = tx.status === 'จ่ายแล้ว';
      const isEven = idx % 2 === 0;

      if (!isPaid) {
        roundRect(paddingX, curY, innerWidth, rowHeight - 2, 4, true, false, null, '#fffbeb');
      } else if (isEven) {
        roundRect(paddingX, curY, innerWidth, rowHeight - 2, 4, true, false, null, '#fafafa');
      }

      // #
      ctx.fillStyle = '#94a3b8';
      this.drawLeft(ctx, String(idx + 1), '400 10px "Prompt", sans-serif', colNumX, curY + 17);

      // Date
      ctx.fillStyle = isPaid ? '#475569' : '#0f172a';
      this.drawLeft(ctx, tx.date || '-', isPaid ? '400 10.5px "Prompt", sans-serif' : '600 10.5px "Prompt", sans-serif', colDateX, curY + 17);

      // Group
      ctx.fillStyle = '#64748b';
      const grpText = (tx.group || '-').length > 11 ? (tx.group || '-').slice(0, 11) + '…' : (tx.group || '-');
      this.drawLeft(ctx, grpText, '400 10.5px "Prompt", sans-serif', colGrpX, curY + 17);

      // Status Pill (Centered using exact measurement)
      if (isPaid) {
        roundRect(pillX, curY + 4, pillW, 18, 5, true, true, '#bbf7d0', '#f0fdf4');
        ctx.fillStyle = '#15803d';
        this.drawCenter(ctx, '✓ จ่ายแล้ว', '700 9.5px "Prompt", sans-serif', pillCenterX, curY + 16);
      } else {
        roundRect(pillX, curY + 4, pillW, 18, 5, true, true, '#fde68a', '#fef3c7');
        ctx.fillStyle = '#b45309';
        this.drawCenter(ctx, '⏳ ค้างจ่าย', '700 9.5px "Prompt", sans-serif', pillCenterX, curY + 16);
      }

      // Amount (Right-aligned using exact measurement)
      ctx.fillStyle = isPaid ? '#64748b' : '#b45309';
      const amtFont = isPaid ? '500 11px "Prompt", sans-serif' : '700 11.5px "Prompt", sans-serif';
      this.drawRight(ctx, `฿${(Number(tx.amount) || 0).toLocaleString()}`, amtFont, colAmtRightX, curY + 17);

      curY += rowHeight;
    });

    curY += 8;

    // 6. Summary Box (Highlights ONLY Unpaid Total, while noting Paid sessions)
    roundRect(paddingX, curY, innerWidth, 68, 12, true, true, '#a7f3d0', '#ecfdf5');

    ctx.fillStyle = '#047857';
    this.drawLeft(
      ctx,
      `สรุป: เรียน ${displayTxs.length} คาบ · ชำระแล้ว ${paidTxs.length} คาบ (฿${paidSum.toLocaleString()}) · ค้างชำระ ${unpaidTxs.length} คาบ`,
      '500 10px "Prompt", sans-serif',
      paddingX + 12,
      curY + 20
    );

    ctx.strokeStyle = '#a7f3d0';
    ctx.beginPath();
    ctx.moveTo(paddingX + 12, curY + 28);
    ctx.lineTo(rightEdge - 12, curY + 28);
    ctx.stroke();

    ctx.fillStyle = '#064e3b';
    this.drawLeft(ctx, 'ยอดค้างชำระที่ต้องโอนทั้งสิ้น', '700 13px "Prompt", sans-serif', paddingX + 14, curY + 52);

    ctx.fillStyle = '#047857';
    this.drawRight(ctx, `฿${unpaidSum.toLocaleString()}`, '800 19px "Prompt", sans-serif', rightEdge - 14, curY + 54);

    curY += 76;

    // 7. Optional Bank Info Box
    if (bankBoxHeight > 0) {
      roundRect(paddingX, curY, innerWidth, 50, 10, true, true, '#e2e8f0', '#f8fafc');
      ctx.fillStyle = '#334155';
      this.drawLeft(ctx, `🏦 ${paymentSettings.bankName || 'บัญชีรับโอน'}: ${paymentSettings.accountNumber || '-'}`, '700 10.5px "Prompt", sans-serif', paddingX + 12, curY + 20);
      ctx.fillStyle = '#64748b';
      const subBank = `ชื่อบัญชี: ${paymentSettings.accountName || '-'}` + (paymentSettings.promptPay ? ` · พร้อมเพย์: ${paymentSettings.promptPay}` : '');
      this.drawLeft(ctx, subBank, '400 10px "Prompt", sans-serif', paddingX + 12, curY + 38);
      curY += 58;
    }

    // 8. Footer Notice (Centered using exact measurement)
    ctx.fillStyle = '#64748b';
    this.drawCenter(ctx, 'ขอบพระคุณผู้ปกครองครับ/ค่ะ 🙏', '400 10.5px "Prompt", sans-serif', width / 2, curY + 14);

    ctx.fillStyle = '#94a3b8';
    this.drawCenter(ctx, 'Money Plus v.4 · Smart Attendance & Billing', '400 9px "Prompt", sans-serif', width / 2, curY + 28);

    // Pre-cache DataURL, Blob & File for instant iPad Web Share
    const dataUrl = canvas.toDataURL('image/png');
    this.currentDataUrl = dataUrl;
    if (previewImg) {
      previewImg.src = dataUrl;
    }

    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) {
          this.currentBlob = blob;
          try {
            this.currentFile = new File([blob], `ใบแจ้งยอด_${student.name}.png`, { type: 'image/png' });
          } catch (e) {
            console.warn('File constructor unsupported', e);
          }
        }
      }, 'image/png');
    }
  },

  // Render All-Students Compact Summary Slip (Name + Amount only for everyone)
  renderAllSummaryCanvas: function(params) {
    const {
      canvas,
      previewImg,
      items = [],       // [{ name, grade, totalAmount, unpaidCount }]
      gradeLabel = 'ทุกระดับชั้น',
      includePaid = false,
      showCount = false,
      showTotal = true,
      showBankInfo = false,
      paymentSettings = {}
    } = params;

    if (!canvas) return;

    const totalUnpaidSum = items.reduce((s, c) => s + (Number(c.totalAmount) || 0), 0);
    const unpaidPeopleCount = items.filter(c => (Number(c.totalAmount) || 0) > 0).length;

    const scale = 2; // Retina 2x
    const width = 380;
    const paddingX = 16;
    const innerWidth = width - (paddingX * 2); // 348
    const rightEdge = width - paddingX;        // 364
    const rowHeight = 32;
    const displayRows = Math.max(items.length, 1);
    const tableHeight = 28 + (displayRows * rowHeight);
    const totalBoxHeight = showTotal ? 62 : 0;
    const bankBoxHeight = (showBankInfo && (paymentSettings.accountNumber || paymentSettings.promptPay)) ? 58 : 0;
    const height = 96 + 14 + tableHeight + (showTotal ? 10 : 4) + totalBoxHeight + bankBoxHeight + 44 + 12;

    canvas.width = width * scale;
    canvas.height = height * scale;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    function roundRect(x, y, w, h, radius, fill, stroke, strokeColor = '#e2e8f0', fillColor = '#ffffff') {
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fillColor;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 1. Base Card Background
    roundRect(0, 0, width, height, 16, true, true, '#cbd5e1', '#ffffff');

    // 2. Header Banner
    const headerGrad = ctx.createLinearGradient(0, 0, width, 92);
    headerGrad.addColorStop(0, '#064e3b');
    headerGrad.addColorStop(1, '#0f766e');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(width - 16, 0);
    ctx.quadraticCurveTo(width, 0, width, 16);
    ctx.lineTo(width, 88);
    ctx.lineTo(0, 88);
    ctx.lineTo(0, 16);
    ctx.quadraticCurveTo(0, 0, 16, 0);
    ctx.closePath();
    ctx.fillStyle = headerGrad;
    ctx.fill();
    ctx.restore();

    // Logo Badge
    roundRect(16, 16, 38, 38, 10, true, false, null, '#ffffff');
    ctx.fillStyle = '#059669';
    ctx.textBaseline = 'middle';
    this.drawCenter(ctx, 'M+', '700 17px "Prompt", sans-serif', 35, 36);
    ctx.textBaseline = 'alphabetic';

    // Header Text
    ctx.fillStyle = '#a7f3d0';
    this.drawLeft(ctx, `MONEY PLUS ACADEMY · ${gradeLabel}`, '600 10px "Prompt", sans-serif', 64, 28);

    ctx.fillStyle = '#ffffff';
    this.drawLeft(ctx, includePaid ? 'สรุปยอดค่าเรียน (รายชื่อทุกคน)' : 'สรุปยอดค้างชำระค่าเรียน', '700 16px "Prompt", sans-serif', 64, 49);

    const now = new Date();
    const thaiMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const dateStr = `ข้อมูล ณ วันที่: ${now.getDate()} ${thaiMonths[now.getMonth()]} ${now.getFullYear() + 543}`;
    ctx.fillStyle = '#d1fae5';
    this.drawLeft(ctx, dateStr, '400 10px "Prompt", sans-serif', 64, 67);

    let curY = 102;

    // 3. Minimal Table Header (Name + Amount)
    const colNumX = paddingX + 10;
    const colNameX = paddingX + 36;
    const colAmtRightX = rightEdge - 14;

    roundRect(paddingX, curY, innerWidth, 26, 6, true, false, null, '#f1f5f9');
    ctx.fillStyle = '#475569';
    this.drawLeft(ctx, '#', '700 10.5px "Prompt", sans-serif', colNumX, curY + 17);
    this.drawLeft(ctx, 'ชื่อนักเรียน', '700 10.5px "Prompt", sans-serif', colNameX, curY + 17);
    this.drawRight(ctx, 'ยอดค้างชำระ', '700 10.5px "Prompt", sans-serif', colAmtRightX, curY + 17);

    curY += 28;

    // 4. Rows
    if (items.length === 0) {
      ctx.fillStyle = '#64748b';
      this.drawCenter(ctx, '🎉 ไม่มียอดค้างชำระ', '600 12px "Prompt", sans-serif', width / 2, curY + 20);
      curY += rowHeight;
    } else {
      items.forEach((st, idx) => {
        const amt = Number(st.totalAmount) || 0;
        const isPaidAll = amt <= 0;
        const isEven = idx % 2 === 0;

        if (!isPaidAll && includePaid) {
          roundRect(paddingX, curY + 1, innerWidth, rowHeight - 2, 5, true, false, null, '#fffbeb');
        } else if (isEven) {
          roundRect(paddingX, curY + 1, innerWidth, rowHeight - 2, 5, true, false, null, '#f8fafc');
        }

        // Row Number
        ctx.fillStyle = '#94a3b8';
        this.drawLeft(ctx, String(idx + 1), '500 11px "Prompt", sans-serif', colNumX, curY + 20);

        // Student Name (+ optional session count)
        let displayName = st.name || '-';
        if (showCount && st.unpaidCount > 0) {
          displayName += ` (${st.unpaidCount} คาบ)`;
        }
        ctx.fillStyle = isPaidAll ? '#64748b' : '#0f172a';
        this.drawLeft(ctx, displayName, isPaidAll ? '500 12.5px "Prompt", sans-serif' : '700 13px "Prompt", sans-serif', colNameX, curY + 20);

        // Amount
        if (isPaidAll) {
          ctx.fillStyle = '#15803d';
          this.drawRight(ctx, '✓ ครบแล้ว', '700 11.5px "Prompt", sans-serif', colAmtRightX, curY + 20);
        } else {
          ctx.fillStyle = '#b45309';
          this.drawRight(ctx, `฿${amt.toLocaleString()}`, '700 13.5px "Prompt", sans-serif', colAmtRightX, curY + 20);
        }

        curY += rowHeight;
      });
    }

    curY += showTotal ? 10 : 4;

    // 5. Optional Total Summary Box
    if (showTotal) {
      roundRect(paddingX, curY, innerWidth, 54, 12, true, true, '#a7f3d0', '#ecfdf5');
      ctx.fillStyle = '#064e3b';
      const labelTxt = includePaid
        ? `ยอดค้างรวม (${unpaidPeopleCount}/${items.length} คน)`
        : `ยอดค้างชำระรวม (${items.length} คน)`;
      this.drawLeft(ctx, labelTxt, '700 12.5px "Prompt", sans-serif', paddingX + 14, curY + 32);

      ctx.fillStyle = '#047857';
      this.drawRight(ctx, `฿${totalUnpaidSum.toLocaleString()}`, '800 19px "Prompt", sans-serif', rightEdge - 14, curY + 34);
      curY += 62;
    }

    // 6. Optional Bank Info Box
    if (bankBoxHeight > 0) {
      roundRect(paddingX, curY, innerWidth, 50, 10, true, true, '#e2e8f0', '#f8fafc');
      ctx.fillStyle = '#334155';
      this.drawLeft(ctx, `🏦 ${paymentSettings.bankName || 'บัญชีรับโอน'}: ${paymentSettings.accountNumber || '-'}`, '700 10.5px "Prompt", sans-serif', paddingX + 12, curY + 20);
      ctx.fillStyle = '#64748b';
      const subBank = `ชื่อบัญชี: ${paymentSettings.accountName || '-'}` + (paymentSettings.promptPay ? ` · พร้อมเพย์: ${paymentSettings.promptPay}` : '');
      this.drawLeft(ctx, subBank, '400 10px "Prompt", sans-serif', paddingX + 12, curY + 38);
      curY += 58;
    }

    // 7. Footer Notice
    ctx.fillStyle = '#64748b';
    this.drawCenter(ctx, 'ขอบพระคุณผู้ปกครองครับ/ค่ะ 🙏', '400 10.5px "Prompt", sans-serif', width / 2, curY + 14);

    ctx.fillStyle = '#94a3b8';
    this.drawCenter(ctx, 'Money Plus v.4 · Smart Attendance & Billing', '400 9px "Prompt", sans-serif', width / 2, curY + 28);

    // Pre-cache DataURL, Blob & File for instant iPad Web Share
    const dataUrl = canvas.toDataURL('image/png');
    this.summaryDataUrl = dataUrl;
    if (previewImg) {
      previewImg.src = dataUrl;
    }

    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (blob) {
          this.summaryBlob = blob;
          try {
            const safeGrade = gradeLabel.replace(/\s+/g, '_');
            this.summaryFile = new File([blob], `สรุปยอดค้างชำระ_${safeGrade}.png`, { type: 'image/png' });
          } catch (e) {
            console.warn('File constructor unsupported', e);
          }
        }
      }, 'image/png');
    }
  }
};

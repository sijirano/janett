// ── State ──────────────────────────────────────────────────────────────
const state = {
  lines: [], // Original lines source of truth
  translatedLines: [], // Current lines in the translated pane
  originalContent: null, // Full raw content of the original file
  subtitleFilename: null,
  subtitleExt: null,
  instructionsContent: null,
  isTranslating: false,
};


//document.addEventListener('DOMContentLoaded', () => {
  // ── DOM refs ────────────────────────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const apiKeyInput          = $('apiKey');
  const modelInput           = $('modelInput');
  const localUrlInput        = $('localUrl');
  const subtitleInput        = $('subtitleInput');
  const instructionsTextarea = $('instructionsTextarea');
  const translateBtn         = $('translateBtn');
  const errorBanner          = $('errorBanner');
  const errorText            = $('errorText');
  const resultArea           = $('resultArea');
  const originalTableContainer = $('originalTableContainer');
  const originalTableBody    = $('originalTableBody');
  const originalSpacer       = $('originalSpacer');
  const selectAllOriginal    = $('selectAllOriginal');
  const translatedTableContainer = $('translatedTableContainer');
  const translatedTableBody  = $('translatedTableBody');
  const translatedSpacer    = $('translatedSpacer');
  const downloadBtn          = $('downloadBtn');
  const sidebarFileInfo      = $('sidebarFileInfo');

  // ── Constants ────────────────────────────────────────────────────────────
  const ROW_HEIGHT = 32;
  const BUFFER = 10;

  // ── Utilities ──────────────────────────────────────────────────────────
  function hasSubtitle()      { return state.lines.length > 0; }
  function hasInstructions()  { return !!state.instructionsContent; }

  function updateTranslateBtn() {
    if (state.isTranslating) return;
    const ready = hasSubtitle() && hasInstructions();
    if (ready) {
      translateBtn.disabled = false;
      if (state.translatedLines.some(function (line) {
	        return line.isTranslated;
        })) {
        translateBtn.innerHTML = '✓ &nbsp;translate again';
        translateBtn.className = 'done';
      } else {
        translateBtn.className = 'ready';
        translateBtn.textContent = 'translate ✦';
      }
    } else {
      translateBtn.disabled = true;
      translateBtn.className = '';
      translateBtn.textContent = 'translate ✦';
    }
  }

  function showError(msg) {
    errorText.textContent = msg;
    errorBanner.style.display = 'block';
  }

  function hideError() {
    errorBanner.style.display = 'none';
  }

  // ── Virtual Scroll Logic ─────────────────────────────────────────────────
  function renderTable(container, tbody, spacer, lines, isOriginal) {
    const scrollTop = container.scrollTop;
    const containerHeight = container.clientHeight;
    
    const totalHeight = lines.length * ROW_HEIGHT;
    spacer.style.height = `${totalHeight}px`;

    const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - BUFFER);
    const endIndex = Math.min(lines.length - 1, Math.floor((scrollTop + containerHeight) / ROW_HEIGHT) + BUFFER);

    tbody.style.transform = `translateY(${startIndex * ROW_HEIGHT}px)`;

    let html = '';
    let allChecked = true;
    for (let i = startIndex; i <= endIndex; i++) {
      const line = lines[i];
      allChecked = allChecked && line.isChecked;
      html += `
        <tr data-id="${line.id}">
          ${isOriginal ? `<td class="col-check"><input type="checkbox" class="line-check" ${line.isChecked ? 'checked' : ''} data-id="${line.id}"></td>` : ''}
          <td class="col-no">${line.id}</td>
          <td class="col-start"><input type="text" class="editable-cell" data-field="start" data-id="${line.id}" value="${line.start}"/></td>
          <td class="col-end"><input type="text" class="editable-cell" data-field="end" data-id="${line.id}" value="${line.end}"/></td>
          <td class="col-speaker"><input type="text" class="editable-cell" data-field="speaker" data-id="${line.id}" value="${line.speaker}"/></td>
          <td class="col-text"><textarea class="editable-cell ${!isOriginal && !line.isTranslated ? 'untranslated' : ''}" data-field="text" data-id="${line.id}">${line.text}</textarea></td>
        </tr>`;
    }
    tbody.innerHTML = html;
    if(isOriginal && allChecked) {
      selectAllOriginal.checked = true;
    } else if(isOriginal) {
       selectAllOriginal.checked = false;
    }
  }

  function refreshViews() {
    renderTable(originalTableContainer, originalTableBody, originalSpacer, state.lines, true);
    renderTable(translatedTableContainer, translatedTableBody, translatedSpacer, state.translatedLines, false);
  }

  // ── Event Listeners for Virtual Scroll ───────────────────────────────────
  let isSyncing = false;

  function syncScroll(source, target) {
    if (isSyncing) return;
    isSyncing = true;
    target.scrollTop = source.scrollTop;
    // We don't call refreshViews here because the target's scroll event 
    // will trigger its own refreshViews via the listener below.
    // However, we need to manually call it for the target to update its content.
    refreshViews(); 
    setTimeout(() => { isSyncing = false; }, 10);
  }

  originalTableContainer.addEventListener('scroll', () => {
    if (!isSyncing) syncScroll(originalTableContainer, translatedTableContainer);
    refreshViews();
  });

  translatedTableContainer.addEventListener('scroll', () => {
    if (!isSyncing) syncScroll(translatedTableContainer, originalTableContainer);
    refreshViews();
  });

  // ── Event Delegation for Table Interactions ─────────────────────────────
  document.addEventListener('change', e => {
    if (e.target.classList.contains('line-check')) {
      const id = parseInt(e.target.dataset.id, 10);
      const isChecked = e.target.checked;
      
      // Update both original and translated line states
      state.lines.forEach(l => { if (l.id === id) l.isChecked = isChecked; });
      state.translatedLines.forEach(l => { if (l.id === id) l.isChecked = isChecked; });
      
      refreshViews();
    }
    if (e.target.id === 'selectAllOriginal') {
      const checked = e.target.checked;
      state.lines.forEach(l => l.isChecked = checked);
      // Also update translated lines to match for consistency if they exist
      state.translatedLines.forEach(l => l.isChecked = checked);
     
      refreshViews();
    }
    updateTranslateBtn();
  });

   document.addEventListener('input', e => {
     if (e.target.classList.contains('editable-cell')) {
       const id = parseInt(e.target.dataset.id, 10);
       const field = e.target.dataset.field;
       const val = e.target.value.trim();
       
       // Update original lines
       const origLine = state.lines.find(l => l.id === id);
       if (origLine) origLine[field] = val;
       
       // Update translated lines
       const transLine = state.translatedLines.find(l => l.id === id);
       if (transLine) {
          transLine[field] = val;
          e.target.classList.remove('untranslated');
       } 
     }
   });

  // ── API Key ─────────────────────────────────────────────────────────────
  let saveKeyTimer;
  apiKeyInput.addEventListener('input', () => {
    clearTimeout(saveKeyTimer);
    saveKeyTimer = setTimeout(() => localStorage.setItem('janett_api_key', apiKeyInput.value), 300);
    updateTranslateBtn();
  });

  let saveModelTimer;
  modelInput.addEventListener('input', () => {
    clearTimeout(saveModelTimer);
    saveModelTimer = setTimeout(() => localStorage.setItem('janett_model', modelInput.value), 300);
    updateTranslateBtn();
  });

  let saveInstructions;
  instructionsTextarea.addEventListener('input', () => {
    clearTimeout(saveInstructions);
    saveInstructions = setTimeout(() => localStorage.setItem('janett_instructions', instructionsTextarea.value), 300);
    updateTranslateBtn();
  });

  // ── Drop zone helper ────────────────────────────────────────────────────
  function setupDropZone(zone, input, accept, onLoad) {
    const iconEl = zone.querySelector('.drop-icon');
    const primaryEl = zone.querySelector('.drop-primary');
    const secondaryEl = zone.querySelector('.drop-secondary');
    const accepted = accept.map(a => a.replace('.', ''));
    let origPrimary = null;
    let origIcon = null;
    let origSecondary = null;

    function restoreDragOrigins() {
      if (origPrimary !== null) {
        primaryEl.innerHTML = origPrimary;
        iconEl.textContent = origIcon;
        if (secondaryEl) secondaryEl.textContent = origSecondary;
        origPrimary = null;
        origIcon = null;
        origSecondary = null;
      }
    }

    zone.addEventListener('click', () => {
      input.click();
    });

    zone.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        input.click();
      }
    });

    zone.addEventListener('dragover', e => {
      e.preventDefault();
      zone.classList.add('drag-over');
      if (origPrimary === null) {
        origPrimary = primaryEl.innerHTML;
        origIcon = iconEl.textContent;
        if (secondaryEl) origSecondary = secondaryEl.textContent;
      }
      primaryEl.textContent = 'Release to upload';
      iconEl.textContent = '⬇';
      if (secondaryEl) secondaryEl.textContent = 'Drop here';
    });

    zone.addEventListener('dragleave', e => {
      if (!zone.contains(e.relatedTarget)) {
        zone.classList.remove('drag-over');
        restoreDragOrigins();
      }
    });

    zone.addEventListener('drop', e => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      restoreDragOrigins();
      const file = e.dataTransfer.files[0];
      if (file) handleFile(zone, accepted, file, onLoad);
    });

    input.addEventListener('change', () => {
      const file = input.files[0];
      if (file) handleFile(zone, accepted, file, onLoad);
    });
  }

  function handleFile(zone, accepted, file, onLoad) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!accepted.includes(ext)) {
      showError(`Expected .${accepted.join(' or .')} file`);
      return;
    }
    const reader = new FileReader();
    reader.onload = e => onLoad(file, e.target.result, ext, zone);
    reader.readAsText(file);
  }

  function setZoneLoaded(zone, filename, meta) {
    zone.classList.remove('drag-over', 'error');
    zone.classList.add('loaded');
    zone.querySelector('.drop-icon').textContent = '✓';
    zone.querySelector('.drop-primary').textContent = filename;
    zone.querySelector('.drop-secondary').textContent = meta;
  }

   // ── Subtitle upload ─────────────────────────────────────────────────────
   setupDropZone(sidebarFileInfo, subtitleInput, ['.ass'], (file, content, ext, zone) => {
     const parsedData = parseSpeechASSWithMetadata(content);

     if (parsedData.length === 0) {
       showError('No speech lines found in the subtitle file.');
       return;
     }

     state.originalContent = content;
     state.lines = parsedData.map(line => ({
       ...line,
       isChecked: true,
       isTranslated: false
     }));

     // Initialize translatedLines with a copy of original lines
     state.translatedLines = state.lines.map(l => ({ ...l, isTranslated: false }));

     state.subtitleFilename = file.name.replace(/\.[^.]+$/, '');
     state.subtitleExt = ext;
     state.translatedContent = null;

     setZoneLoaded(zone, file.name, `${state.lines.length.toLocaleString()} lines`);
     hideError();
     
     if (resultArea) {
      resultArea.style.display = 'none';
     }
     
     refreshViews();
     updateTranslateBtn();
     downloadBtn.disabled = false;
     downloadBtn.classList.add('ready');
   });

   // ── Instructions textarea ────────────────────────────────────────────────
   instructionsTextarea.addEventListener('input', () => {
     state.instructionsContent = instructionsTextarea.value.trim() || null;
     updateTranslateBtn();
   });

   // ── Translate ───────────────────────────────────────────────────────────
   translateBtn.addEventListener('click', async () => {
     if (state.isTranslating) return;
     hideError();

     if (!hasSubtitle()) { showError('Please upload a subtitle file first.'); return; }
     if (!state.instructionsContent) { showError('Please enter instructions first.'); return; }

     const apiKey  = apiKeyInput.value.trim();
     const baseUrl = localUrlInput.value.trim() || 'https://openrouter.ai/api/v1';

     if (baseUrl.includes("openrouter") && !apiKey) { showError('Please enter your API key.'); return; }

     const model = modelInput.value.trim() || 'default';

     state.isTranslating = true;
     translateBtn.disabled = true;
     translateBtn.className = 'loading';
     translateBtn.innerHTML = '<div class="spinner"></div> translating…';

     resultArea.style.display = 'block';

     try {
       await translate(apiKey, baseUrl, model, state.instructionsContent);
       state.translatedContent = 'Success';
       updateTranslateBtn();
     } catch (err) {
       showError(err.message || 'An unexpected error occurred.');
       state.isTranslating = false;
       updateTranslateBtn();
     } finally {
       resultArea.style.display = 'block';
       state.isTranslating = false;
       translateBtn.className = '';
       translateBtn.textContent = 'translate ✦';
     }
   });

   // ── Speech extraction ───────────────────────────────────────────────────
   function parseSpeechASSWithMetadata(content) {
     const lines = content.split('\n');
     const speechLines = [];

     for (let i = 0; i < lines.length; i++) {
       if (/^Dialogue:/i.test(lines[i])) {
         const parts = lines[i].split(',');
         const start = parts[1] ? parts[1].trim() : '';
         const end = parts[2] ? parts[2].trim() : '';
         const speaker = parts[4] ? parts[4].trim() : '';
         const text = parts.slice(9).join(',').trim();
         
         if (text) {
           speechLines.push({
             id: speechLines.length + 1,
             start,
             end,
             speaker,
             text,
             lineIdx: i
           });
         }
       }
     }
     return speechLines;
   }

  // ── API headers helper ───────────────────────────────────────────────────
  function buildHeaders(apiKey, baseUrl) {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    if (baseUrl.includes('openrouter.ai')) {
      headers['HTTP-Referer'] = 'http://localhost';
      headers['X-Title'] = 'janett';
    }
    return headers;
  }

   // ── Translation function ────────────────────────────────────────────────
   const CONCURRENCY = 5;
   const MAX_RETRIES = 4;

    async function translate(apiKey, baseUrl, model, instructionsContent) {
      const linesToTranslate = state.lines.filter(l => l.isChecked);
      if (linesToTranslate.length === 0) throw new Error('No lines selected for translation.');

      const total = linesToTranslate.length;
      let completed = 0;
      let lineIdx = 0;

      translateBtn.innerText = `Translating 0 / ${total} lines`;

      async function worker() {
        while (lineIdx < linesToTranslate.length) {
          const currentIdxInToTranslate = lineIdx++;
          const line = linesToTranslate[currentIdxInToTranslate];
          // Find the actual index in state.lines to provide correct context
          const actualIndex = state.lines.findIndex(l => l.id === line.id);
          
          let lastError;
          for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
               const translatedText = await translateLine(apiKey, baseUrl, model, instructionsContent, line, actualIndex, line.speaker);
              
              // Update translated state
              const transLine = state.translatedLines.find(l => l.id === line.id);
              if (transLine) {
                transLine.text = translatedText;
                transLine.isTranslated = true;
              }
              
              completed++;
              translateBtn.innerText = `Translating ${completed} / ${total} lines`;
              refreshViews();
              lastError = null;
              break;
            } catch (err) {
              if (err.message.startsWith('Row count mismatch') && attempt < MAX_RETRIES) {
                lastError = err;
              } else {
                throw err;
              }
            }
          }
          if (lastError) throw lastError;
        }
      }

      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, worker));
      refreshViews();
    }
              
              

    async function translateLine(apiKey, baseUrl, model, instructionsContent, line, index, speaker) {
      const allLines = state.lines;
      let contextLines = [];

      if (allLines.length > 1) {
        if (index === 0) {
          // First line: 2 lines after
          contextLines = allLines.slice(1, 3);
        } else if (index === allLines.length - 1) {
          // Last line: 2 lines before
          contextLines = allLines.slice(Math.max(0, index - 2), index);
        } else {
          // Middle: 2 before and 2 after
          const before = allLines.slice(Math.max(0, index - 2), index);
          const after = allLines.slice(index + 1, index + 3);
          contextLines = [...before, ...after];
        }
      }

      const contextString = contextLines.length > 0 
        ? `Context lines for reference:\n${contextLines.map(l => `[${l.id}] ${l.speaker ? l.speaker + ': ' : ''}${l.text}`).join('\n')}\n`
        : '';

      const systemPrompt = `You are a professional subtitle translator.

Translation instructions:
---
${instructionsContent}
---
You will receive a single subtitle line to translate, along with some surrounding lines for context.

${contextString}
You will receive the target line in this format:
[${line.id}]
${line.text}

Return ONLY the translated line in the exact same format:
[${line.id}]
translated text

Preserve formatting tags like <i>, <b>, <u> if present. Do not add commentary or extra text.`;

      const userMessage = `[${line.id}]\n${line.text}`;

      const headers = buildHeaders(apiKey, baseUrl);
      const body = {  messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMessage }], max_tokens: 512 };
      if (model) body.model = model;

      let response;
      try {
        response = await fetch(`${baseUrl}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body) });
      } catch (err) {
        if (!navigator.onLine) throw new Error('You appear to be offline. Please check your internet connection.');
        throw new Error(`Network error: ${err.message}`);
      }

      if (!response.ok) {
        let errMsg = `API error ${response.status}`;
        try {
          const errBody = await response.json();
          errMsg = errBody?.error?.message || errBody?.message || errMsg;
        } catch (_) {}
        throw new Error(errMsg);
      }

      let content;
      try {
        const data = await response.json();
        content = data?.choices?.[0]?.message?.content?.trim() || '';
      } catch (_) {
        throw new Error('Failed to parse API response.');
      }

      if (!content) {
        throw new Error('A translation returned empty. Please try again.');
      }

      const parsed = parseTranslations(content);
      const parsedCount = Object.keys(parsed).length;
      if (parsedCount !== 1) {
        throw new Error(`Row count mismatch: sent 1 line but received ${parsedCount}. The model may have added extra lines.`);
      }

      return Object.values(parsed)[0];
    }

   function parseTranslations(response) {
     const translations = {};
     const parts = response.split(/\[(\d+)\]\n?/);
     for (let i = 1; i < parts.length - 1; i += 2) {
       const id = parseInt(parts[i], 10);
       const text = parts[i + 1].trim();
       if (id && text) translations[id] = text;
     }
     return translations;
   }

   // ── Download ────────────────────────────────────────────────────────────
    downloadBtn.addEventListener('click', () => {
      if (state.translatedLines.length === 0) return;
      const ext = state.subtitleExt || 'ass';
      const filename = `${state.subtitleFilename || 'subtitles'}-translated.${ext}`;
      
      let content = '';
      if (ext === 'ass' && state.originalContent) {
          const originalLines = state.originalContent.split(/\r?\n/);
          const newLines = originalLines.map(line => {
            if (/^Dialogue:/i.test(line)) {
              const parts = line.split(',');
              // Based on parseSpeechASSWithMetadata:
              // start = parts[1], end = parts[2], speaker = parts[4]
              const start = parts[1]?.trim();
              const end = parts[2]?.trim();
              const speaker = parts[4]?.trim();

              const transLine = state.translatedLines.find(l => 
                l.start === start && l.end === end && l.speaker === speaker
              );

              if (transLine) {
                let commaCount = 0;
                let commaIndex = -1;
                for (let i = 0; i < line.length; i++) {
                  if (line[i] === ',') {
                    commaCount++;
                    if (commaCount === 9) {
                      commaIndex = i;
                      break;
                    }
                  }
                }
                
                if (commaIndex !== -1) {
                  return line.substring(0, commaIndex + 1) + transLine.text;
                }
              }
            }
            return line;
          });
           content = newLines.join('\n');
        } else {
         // Fallback for non-ASS or missing original content
         content = state.translatedLines.map(l => `Dialogue: 0,${l.start},${l.end},${l.speaker},,0,0,0,,${l.text}`).join('\n');
      }

      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    });
          

 

 
   // ── Init ────────────────────────────────────────────────────────────────
   const SAMPLE_INSTRUCTIONS = `-The original subtitles are in {ORIGINAL_LANGUAGE}
-The target subtitles must be in {TARGET_LANGUAGE}
-Each translated line must have roughly the same length as the original`;

   // Restore API key from localStorage
   const savedKey = localStorage.getItem('janett_api_key') || '';
   if (savedKey) {
     apiKeyInput.value = savedKey;
   }

   // Restore model from localStorage
   const savedModel = localStorage.getItem('janett_model') || 'default';
   if (savedModel) {
     modelInput.value = savedModel;
   }

   // Restore instructions from localStorage
   const savedInstructions = localStorage.getItem('janett_instructions') || SAMPLE_INSTRUCTIONS;
   if (savedInstructions) {
     instructionsTextarea.value = savedInstructions;
     state.instructionsContent = savedInstructions;
   }

   
   updateTranslateBtn();
//});

  

  

/*
  app.js
  Motor del simulador de exámenes universitarios: arma cada intento (mezclando preguntas y opciones),
  dibuja la pregunta según su tipo, califica, controla el temporizador y las tres
  pantallas (inicio / examen / resultados), y maneja el reintento de preguntas falladas.

  No contiene texto de preguntas: todo el contenido vive en preguntas.js, que debe
  cargarse ANTES que este archivo (define las variables globales TOPICS y QUESTION_BANK
  que aquí se usan de solo lectura).
*/
(function(){
"use strict";

// Busca los metadatos (nombre, color) de un tema por su id.
function topicOf(id){ for(var i=0;i<TOPICS.length;i++){ if(TOPICS[i].id===id) return TOPICS[i]; } return TOPICS[0]; }
var ALL_IDS = QUESTION_BANK.map(function(q){return q.id;});

// ---------- utils ----------

// Fisher-Yates: devuelve una copia del arreglo en orden aleatorio.
function shuffle(arr){
  var a = arr.slice();
  for(var i=a.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=a[i]; a[i]=a[j]; a[j]=t; }
  return a;
}
var ACCENT_MAP = {'á':'a','à':'a','ä':'a','â':'a','é':'e','è':'e','ë':'e','ê':'e','í':'i','ì':'i','ï':'i','î':'i','ó':'o','ò':'o','ö':'o','ô':'o','ú':'u','ù':'u','ü':'u','û':'u','ñ':'n'};
function stripAccents(s){
  var out='';
  for(var i=0;i<s.length;i++){
    var c=s.charAt(i).toLowerCase();
    out += ACCENT_MAP[c] || c;
  }
  return out;
}
// Normaliza texto para comparar respuestas de "completar": sin acentos, minúsculas y sin puntuación.
function normalize(s){
  return stripAccents((s||'').toString()).trim().replace(/[^\w\s]/g,'').replace(/\s+/g,' ');
}
function hasSelection(ans, index){
  return !!ans.selections && Object.prototype.hasOwnProperty.call(ans.selections, index);
}
// Helper para crear elementos DOM sin escribir HTML a mano (evita fugas de XSS con texto de usuario).
function el(tag, props, children){
  var e = document.createElement(tag);
  if(props){
    for(var k in props){
      if(k==='class') e.className = props[k];
      else if(k==='text') e.textContent = props[k];
      else if(k.indexOf('on')===0 && typeof props[k]==='function') e.addEventListener(k.slice(2), props[k]);
      else e.setAttribute(k, props[k]);
    }
  }
  (children||[]).forEach(function(c){ if(c) e.appendChild(c); });
  return e;
}
function fmtTime(sec){ var m=Math.floor(sec/60), s=sec%60; return (m<10?'0':'')+m+':'+(s<10?'0':'')+s; }

// ---------- state ----------
// Estado global del intento actual (examen completo o ronda de reintento).
var state = {
  qById:{}, answers:{}, order:[], index:0, mode:'exam',
  timeLeft:120*60, timerId:null, lastRetryStats:null,
  qTime:{}, curId:null, curStart:0
};

// Crea una copia "de ejecución" de una pregunta con sus opciones/pares ya mezclados.
function buildRuntimeFor(q){
  var rq = JSON.parse(JSON.stringify(q));
  if(rq.type==='mc'){
    var opts = rq.options.map(function(t,i){return {text:t, orig:i};});
    opts = shuffle(opts);
    rq.runtimeOptions = opts.map(function(o){return o.text;});
    rq.runtimeCorrect = opts.findIndex(function(o){return o.orig===rq.answerIndex;});
  } else if(rq.type==='vf'){
    var base = shuffle([{text:'Verdadero', val:true},{text:'Falso', val:false}]);
    rq.runtimeOptions = base.map(function(o){return o.text;});
    rq.runtimeCorrect = base.findIndex(function(o){return o.val===rq.answer;});
  } else if(rq.type==='match' || rq.type==='connect'){
    rq.runtimePairs = shuffle(rq.pairs);
    rq.runtimePool = shuffle(rq.pairs.map(function(p){return p.r;}));
  } else if(rq.type==='diagram'){
    rq.runtimePool = shuffle(rq.pool);
  } else if(rq.type==='fill_group'){
    rq.runtimePool = shuffle(rq.wordBank);
  }
  return rq;
}

// Califica una pregunta ya respondida (0..1). Sin "checked" no cuenta como respondida.
function questionScore(q, ans){
  if(!q || !ans || !ans.checked) return {score:0, status:'unanswered'};
  if(q.type==='mc' || q.type==='vf'){
    return ans.selected===q.runtimeCorrect ? {score:1,status:'correct'} : {score:0,status:'incorrect'};
  }
  if(q.type==='fill'){
    var norm = normalize(ans.text||'');
    var ok = q.answers.some(function(a){return normalize(a)===norm;});
    return {score: ok?1:0, status: ok?'correct':'incorrect'};
  }
  if(q.type==='vf_group'){
    var correctVF=0;
    q.statements.forEach(function(item,i){ if(hasSelection(ans,i) && ans.selections[i]===item.answer) correctVF++; });
    var fracVF = q.statements.length ? correctVF/q.statements.length : 0;
    return {score:fracVF, status:fracVF===1?'correct':(fracVF>0?'partial':'incorrect')};
  }
  if(q.type==='fill_group'){
    var correctFill=0;
    q.items.forEach(function(item,i){ if(ans.selections && ans.selections[i]===item.answer) correctFill++; });
    var fracFill = q.items.length ? correctFill/q.items.length : 0;
    return {score:fracFill, status:fracFill===1?'correct':(fracFill>0?'partial':'incorrect')};
  }
  if(q.type==='match' || q.type==='diagram' || q.type==='connect'){
    var slots = q.type==='diagram' ? q.slots : q.runtimePairs;
    var total=slots.length, correct=0;
    slots.forEach(function(s,i){
      var key = q.type==='diagram' ? s.key : i;
      var target = q.type==='diagram' ? s.correct : s.r;
      var sel = ans.selections ? ans.selections[key] : null;
      if(sel===target) correct++;
    });
    var frac = total ? correct/total : 0;
    return {score:frac, status: frac===1?'correct':(frac>0?'partial':'incorrect')};
  }
  if(q.type==='open'){
    return {score: ans.knewIt ? 1 : 0, status: ans.knewIt ? 'correct' : 'incorrect'};
  }
  return {score:0,status:'unanswered'};
}
function getStatus(id){ return questionScore(state.qById[id], state.answers[id]).status; }
function isFailed(id){ return getStatus(id)!=='correct'; }

// ---------- start ----------
function renderTopicChips(){
  var wrap = document.getElementById('topic-chips'); wrap.innerHTML='';
  TOPICS.forEach(function(t){
    wrap.appendChild(el('span',{class:'topic-chip'},[
      el('span',{class:'dot', style:'background:var('+t.color+')'}),
      el('span',{text:t.short})
    ]));
  });
}
function showScreen(name){
  document.getElementById('screen-start').hidden = name!=='start';
  document.getElementById('screen-exam').hidden = name!=='exam';
  document.getElementById('screen-results').hidden = name!=='results';
  // Reinicia la animación de entrada de la pantalla que se acaba de mostrar
  // (prefers-reduced-motion la anula por completo desde el CSS).
  var shown = document.getElementById('screen-'+name);
  shown.classList.remove('screen-in');
  void shown.offsetWidth;
  shown.classList.add('screen-in');
  window.scrollTo(0,0);
}

// ---------- exam flow ----------

// Arranca un examen completo: baraja las preguntas (ver QUESTION_BANK en preguntas.js) y arranca el temporizador de 120 min.
function startExam(){
  state.qById = {};
  QUESTION_BANK.forEach(function(q){ state.qById[q.id] = buildRuntimeFor(q); });
  state.answers = {};
  state.order = shuffle(ALL_IDS.slice());
  state.index = 0;
  state.mode = 'exam';
  state.lastRetryStats = null;
  state.timeLeft = 120*60;
  state.qTime = {}; state.curId = null;
  showScreen('exam');
  syncTopbarMode();
  renderPalette(); renderQuestion();
  if(state.timerId) clearInterval(state.timerId);
  state.timerId = setInterval(tick,1000);
  updateTimerDisplay();
}

// Arranca una ronda solo con las preguntas falladas (sin temporizador).
function startRetry(ids){
  ids.forEach(function(id){
    var orig = QUESTION_BANK.find(function(q){return q.id===id;});
    state.qById[id] = buildRuntimeFor(orig);
    state.answers[id] = {};
  });
  state.order = shuffle(ids.slice());
  state.index = 0;
  state.mode = 'retry';
  state.lastRetryStats = null;
  state.qTime = {}; state.curId = null;
  if(state.timerId){ clearInterval(state.timerId); state.timerId=null; }
  showScreen('exam');
  syncTopbarMode();
  renderPalette(); renderQuestion();
}

// Muestra u oculta el temporizador / la etiqueta de "Reintento" en la barra superior.
function syncTopbarMode(){
  var isRetry = state.mode==='retry';
  document.getElementById('timer').hidden = isRetry;
  document.getElementById('mode-pill').hidden = !isRetry;
  if(isRetry) document.getElementById('mode-pill').textContent = 'Reintento · '+state.order.length+' preguntas';
  document.getElementById('btn-finish-top').textContent = isRetry ? 'Terminar reintento' : 'Finalizar';
}

function tick(){
  state.timeLeft--;
  updateTimerDisplay();
  if(state.timeLeft<=0){ state.timeLeft=0; updateTimerDisplay(); finishExam(); }
}
function updateTimerDisplay(){
  var t = document.getElementById('timer');
  document.getElementById('timer-txt').textContent = fmtTime(Math.max(0,state.timeLeft));
  t.classList.toggle('low', state.timeLeft<=300);
}

// Suma al reloj de la pregunta que estaba abierta el tiempo transcurrido y abre el de la nueva.
function flushTime(nextId){
  var now = Date.now();
  if(state.curId && state.mode==='exam'){ state.qTime[state.curId] = (state.qTime[state.curId]||0) + (now-state.curStart)/1000; }
  state.curId = nextId||null; state.curStart = now;
}

function ensureAns(id){ if(!state.answers[id]) state.answers[id]={}; return state.answers[id]; }

// Dibuja la cuadrícula de números: verde/rojo/ámbar según el estado de cada pregunta.
function renderPalette(){
  var grid = document.getElementById('palette-grid'); grid.innerHTML='';
  state.order.forEach(function(id, i){
    var st = getStatus(id);
    var btn = el('button',{class:'pnum', text:String(i+1), onclick:function(){ state.index=i; renderQuestion(); renderPalette(); }});
    if(st==='correct') btn.classList.add('p-correct');
    else if(st==='incorrect') btn.classList.add('p-incorrect');
    else if(st==='partial') btn.classList.add('p-partial');
    if(i===state.index) btn.classList.add('current');
    grid.appendChild(btn);
  });
}
document.getElementById('palette-toggle').addEventListener('click', function(){
  var grid = document.getElementById('palette-grid');
  var expanded = this.getAttribute('aria-expanded')==='true';
  this.setAttribute('aria-expanded', String(!expanded));
  grid.hidden = expanded;
});

function goNext(){
  if(state.index < state.order.length-1){ state.index++; renderQuestion(); renderPalette(); }
  else finishExam();
}
function feedbackTitle(status){
  return {correct:'✓ Correcto', incorrect:'✗ Incorrecto', partial:'≈ Parcialmente correcto'}[status] || '';
}

// Dibuja la pregunta actual completa (enunciado + interacción + retroalimentación si ya se respondió).
// Se re-ejecuta en cada interacción del usuario, así que cada bloque de tipo maneja su propio
// estado "checked" (bloqueado) leyendo/escribiendo directamente sobre el objeto `ans`.
function renderQuestion(){
  var id = state.order[state.index];
  flushTime(id);
  var q = state.qById[id];
  var ans = ensureAns(id);
  var card = document.getElementById('qcard');
  card.innerHTML='';
  // Reinicia la animación de entrada en cada pregunta nueva (mismo nodo, por eso se
  // fuerza un reflow); prefers-reduced-motion la anula por completo desde el CSS.
  card.classList.remove('rise-in');
  void card.offsetWidth;
  card.classList.add('rise-in');

  var t = topicOf(q.topic);
  var typeLabels = {mc:'Opción múltiple', vf:'Verdadero / Falso', fill:'Completar', match:'Relacionar', open:'Pregunta abierta', diagram:'Diagrama', connect:'Conectar'};
  if(q.type==='vf_group') typeLabels.vf_group='Verdadero / Falso · '+q.statements.length+' incisos';
  if(q.type==='fill_group') typeLabels.fill_group='Completar · '+q.items.length+' incisos';

  card.appendChild(el('div',{class:'qmeta'},[
    el('span',{class:'qtag', style:'background:color-mix(in srgb, var('+t.color+') 18%, transparent); color:var('+t.color+')', text:t.short}),
    el('span',{class:'qtypepill', text:typeLabels[q.type]})
  ]));
  card.appendChild(el('div',{class:'qprompt', text:q.prompt}));

  var body = el('div',{class:'qbody'});
  card.appendChild(body);
  var footer = el('div',{});
  card.appendChild(footer);

  var letters = ['A','B','C','D'];

  // ---- MC / VF ----
  if(q.type==='mc' || q.type==='vf'){
    q.runtimeOptions.forEach(function(opt, i){
      var cls = 'opt-btn';
      if(ans.checked){
        cls += ' locked';
        if(i===q.runtimeCorrect) cls += ' correct-answer';
        else if(i===ans.selected) cls += ' wrong-answer';
      }
      var btn = el('button',{class:cls},[ el('span',{class:'letter', text:letters[i]||String(i+1)}), el('span',{text:opt}) ]);
      if(!ans.checked){
        btn.addEventListener('click', function(){ ans.selected=i; ans.checked=true; renderQuestion(); renderPalette(); });
      }
      body.appendChild(btn);
    });
    if(ans.checked){
      var st = questionScore(q, ans).status;
      footer.appendChild(el('div',{class:'feedback-panel '+st},[
        el('div',{class:'fb-title', text:feedbackTitle(st)}),
        el('div',{class:'fb-explain', text:q.explain})
      ]));
      footer.appendChild(el('button',{class:'next-btn', text: state.index===state.order.length-1 ? (state.mode==='retry'?'Terminar reintento':'Finalizar examen') : 'Siguiente →', onclick:goNext}));
    }
  }

  // ---- VERDADERO / FALSO AGRUPADO ----
  else if(q.type==='vf_group'){
    if(!ans.selections) ans.selections = {};
    var checkBtnVG = el('button',{class:'check-btn', text:'Comprobar las 8 afirmaciones'});
    function vfGroupComplete(){ return q.statements.every(function(item,i){ return hasSelection(ans,i); }); }

    q.statements.forEach(function(item,i){
      var chosen = ans.selections[i];
      var itemCorrect = ans.checked && chosen===item.answer;
      var row = el('div',{class:'group-row vf-group-row'+(ans.checked?(itemCorrect?' row-correct':' row-incorrect'):'')});
      row.appendChild(el('div',{class:'group-statement'},[
        el('span',{text:item.text})
      ]));
      var controls = el('div',{class:'vf-group-controls', role:'radiogroup', 'aria-label':'Afirmación '+String(i+1)});
      [{label:'Verdadero',value:true},{label:'Falso',value:false}].forEach(function(option){
        var selected = hasSelection(ans,i) && chosen===option.value;
        var cls='vf-group-choice'+(selected?' selected':'');
        if(ans.checked){
          cls+=' locked';
          if(option.value===item.answer) cls+=' correct-answer';
          else if(selected) cls+=' wrong-answer';
        }
        var btn=el('button',{class:cls, text:option.label, role:'radio', 'aria-checked':String(selected)});
        btn.disabled=!!ans.checked;
        if(!ans.checked){
          btn.addEventListener('click',function(){ ans.selections[i]=option.value; renderQuestion(); renderPalette(); });
        }
        controls.appendChild(btn);
      });
      row.appendChild(controls);
      if(ans.checked){
        row.appendChild(el('div',{class:'group-item-feedback '+(itemCorrect?'ok':'bad'), text:(itemCorrect?'✓ ':'✗ Correcta: '+(item.answer?'Verdadero':'Falso')+'. ')+item.explain}));
      }
      body.appendChild(row);
    });

    if(!ans.checked){
      checkBtnVG.disabled=!vfGroupComplete();
      checkBtnVG.addEventListener('click',function(){ if(vfGroupComplete()){ ans.checked=true; renderQuestion(); renderPalette(); } });
      footer.appendChild(checkBtnVG);
    } else {
      var resultVG=questionScore(q,ans);
      var correctVG=Math.round(resultVG.score*q.statements.length);
      footer.appendChild(el('div',{class:'feedback-panel '+resultVG.status},[
        el('div',{class:'fb-title', text:feedbackTitle(resultVG.status)}),
        el('div',{class:'fb-explain', text:'Acertaste '+correctVG+' de '+q.statements.length+' afirmaciones.'}),
        el('div',{class:'fb-explain', text:q.explain})
      ]));
      footer.appendChild(el('button',{class:'next-btn', text: state.index===state.order.length-1 ? (state.mode==='retry'?'Terminar reintento':'Finalizar examen') : 'Siguiente →', onclick:goNext}));
    }
  }

  // ---- FILL ----
  else if(q.type==='fill'){
    var row = el('div',{class:'fill-row'});
    var input = el('input',{type:'text', class:'fill-input', id:'fill-'+q.id, autocomplete:'off', placeholder:'Escribe tu respuesta...'});
    input.value = ans.text || '';
    if(ans.checked){
      input.disabled = true;
      var okf = questionScore(q,ans).status==='correct';
      input.classList.add(okf?'correct-answer':'wrong-answer');
    }
    row.appendChild(input);
    body.appendChild(row);
    if(!ans.checked){
      body.appendChild(el('div',{class:'fill-hint', text:'No importan mayúsculas ni acentos. Presiona Enter o el botón para comprobar.'}));
      var checkBtn = el('button',{class:'check-btn', text:'Comprobar respuesta', disabled:'disabled'});
      checkBtn.disabled = !(ans.text && ans.text.trim());
      function doCheck(){ if(ans.text && ans.text.trim()){ ans.checked=true; renderQuestion(); renderPalette(); } }
      input.addEventListener('input', function(){ ans.text=input.value; checkBtn.disabled = !(ans.text && ans.text.trim()); });
      input.addEventListener('keydown', function(ev){ if(ev.key==='Enter'){ ev.preventDefault(); doCheck(); } });
      checkBtn.addEventListener('click', doCheck);
      body.appendChild(checkBtn);
    } else {
      var stf = questionScore(q,ans).status;
      var fb = el('div',{class:'feedback-panel '+stf},[ el('div',{class:'fb-title', text:feedbackTitle(stf)}) ]);
      if(stf!=='correct') fb.appendChild(el('div',{class:'fb-explain'},[ el('b',{text:'Respuesta correcta: '}), document.createTextNode(q.answers[0]) ]));
      fb.appendChild(el('div',{class:'fb-explain', text:q.explain}));
      footer.appendChild(fb);
      footer.appendChild(el('button',{class:'next-btn', text: state.index===state.order.length-1 ? (state.mode==='retry'?'Terminar reintento':'Finalizar examen') : 'Siguiente →', onclick:goNext}));
    }
  }

  // ---- COMPLETAR AGRUPADO ----
  else if(q.type==='fill_group'){
    if(!ans.selections) ans.selections = {};
    var bank=el('div',{class:'fill-group-bank', 'aria-label':'Banco de palabras'},[
      el('div',{class:'fill-group-bank-title', text:'Banco de palabras'})
    ]);
    q.runtimePool.forEach(function(term){ bank.appendChild(el('span',{class:'fill-group-term', text:term})); });
    body.appendChild(bank);

    var checkBtnFG=el('button',{class:'check-btn', text:'Comprobar las 8 frases'});
    function fillGroupComplete(){ return q.items.every(function(item,i){ return typeof ans.selections[i]==='string' && ans.selections[i]!==''; }); }

    q.items.forEach(function(item,i){
      var parts=item.text.split('___');
      var chosen=ans.selections[i]||'';
      var itemCorrect=ans.checked && chosen===item.answer;
      var row=el('div',{class:'group-row fill-group-row'+(ans.checked?(itemCorrect?' row-correct':' row-incorrect'):'')});
      var sentence=el('label',{class:'fill-group-sentence', for:'fill-group-'+q.id+'-'+i});
      sentence.appendChild(el('span',{class:'group-number', text:String(i+1)}));
      sentence.appendChild(document.createTextNode(parts[0]));
      var sel=el('select',{class:'fill-group-select', id:'fill-group-'+q.id+'-'+i});
      sel.appendChild(el('option',{value:'', text:'Selecciona...'}));
      q.runtimePool.forEach(function(term){ var opt=el('option',{value:term,text:term}); if(chosen===term) opt.selected=true; sel.appendChild(opt); });
      sel.disabled=!!ans.checked;
      if(!ans.checked){
        sel.addEventListener('change',function(){ ans.selections[i]=sel.value||''; checkBtnFG.disabled=!fillGroupComplete(); renderPalette(); });
      }
      sentence.appendChild(sel);
      sentence.appendChild(document.createTextNode(parts[1]||''));
      row.appendChild(sentence);
      if(ans.checked){
        row.appendChild(el('div',{class:'group-item-feedback '+(itemCorrect?'ok':'bad'), text:itemCorrect?'✓ Correcto':'✗ Respuesta correcta: '+item.answer}));
      }
      body.appendChild(row);
    });

    if(!ans.checked){
      checkBtnFG.disabled=!fillGroupComplete();
      checkBtnFG.addEventListener('click',function(){ if(fillGroupComplete()){ ans.checked=true; renderQuestion(); renderPalette(); } });
      footer.appendChild(checkBtnFG);
    } else {
      var resultFG=questionScore(q,ans);
      var correctFG=Math.round(resultFG.score*q.items.length);
      footer.appendChild(el('div',{class:'feedback-panel '+resultFG.status},[
        el('div',{class:'fb-title', text:feedbackTitle(resultFG.status)}),
        el('div',{class:'fb-explain', text:'Acertaste '+correctFG+' de '+q.items.length+' frases.'}),
        el('div',{class:'fb-explain', text:q.explain})
      ]));
      footer.appendChild(el('button',{class:'next-btn', text: state.index===state.order.length-1 ? (state.mode==='retry'?'Terminar reintento':'Finalizar examen') : 'Siguiente →', onclick:goNext}));
    }
  }

  // ---- OPEN ---- (texto libre -> revela respuesta modelo -> el usuario se autoevalúa)
  else if(q.type==='open'){
    var ta = el('textarea',{class:'open-ta', id:'open-'+q.id, placeholder:'Escribe tu respuesta...'});
    ta.value = ans.text || '';
    body.appendChild(ta);

    if(!ans.checked){
      if(!ans.revealed){
        ta.addEventListener('input', function(){ ans.text=ta.value; revealBtn.disabled = !(ans.text && ans.text.trim()); });
        var revealBtn = el('button',{class:'check-btn', text:'Ver respuesta modelo y autoevaluarme'});
        revealBtn.disabled = !(ans.text && ans.text.trim());
        revealBtn.addEventListener('click', function(){ ans.revealed=true; renderQuestion(); });
        body.appendChild(revealBtn);
      } else {
        ta.disabled = true;
        body.appendChild(el('div',{class:'model-box'},[ el('b',{text:'Respuesta modelo: '}), document.createTextNode(q.model) ]));
        var sgRow = el('div',{class:'sg-row'});
        var yesBtn = el('button',{class:'sg-btn', text:'✓ La sabía'});
        var noBtn = el('button',{class:'sg-btn', text:'✗ No la sabía'});
        yesBtn.addEventListener('click', function(){ ans.knewIt=true; ans.checked=true; renderQuestion(); renderPalette(); });
        noBtn.addEventListener('click', function(){ ans.knewIt=false; ans.checked=true; renderQuestion(); renderPalette(); });
        sgRow.appendChild(yesBtn); sgRow.appendChild(noBtn);
        body.appendChild(sgRow);
      }
    } else {
      ta.disabled = true;
      body.appendChild(el('div',{class:'model-box'},[ el('b',{text:'Respuesta modelo: '}), document.createTextNode(q.model) ]));
      var sgRow2 = el('div',{class:'sg-row'});
      var yesBtn2 = el('button',{class:'sg-btn locked'+(ans.knewIt?' chosen-yes':''), text:'✓ La sabía'});
      var noBtn2 = el('button',{class:'sg-btn locked'+(ans.knewIt===false?' chosen-no':''), text:'✗ No la sabía'});
      sgRow2.appendChild(yesBtn2); sgRow2.appendChild(noBtn2);
      body.appendChild(sgRow2);
      var sto = ans.knewIt? 'correct':'incorrect';
      footer.appendChild(el('div',{class:'feedback-panel '+sto},[ el('div',{class:'fb-title', text: ans.knewIt? '✓ Marcada como sabida':'✗ Marcada como no sabida'}) ]));
      footer.appendChild(el('button',{class:'next-btn', text: state.index===state.order.length-1 ? (state.mode==='retry'?'Terminar reintento':'Finalizar examen') : 'Siguiente →', onclick:goNext}));
    }
  }

  // ---- MATCH ---- (relacionar con listas desplegables)
  else if(q.type==='match'){
    if(!ans.selections) ans.selections = {};
    var checkBtnM = el('button',{class:'check-btn', text:'Comprobar respuestas'});
    q.runtimePairs.forEach(function(pair, i){
      var rowCls = 'match-row';
      if(ans.checked) rowCls += (ans.selections[i]===pair.r ? ' row-correct' : ' row-incorrect');
      var row = el('div',{class:rowCls});
      row.appendChild(el('div',{class:'match-l'},[
        document.createTextNode(pair.l),
        (ans.checked ? el('span',{class:'row-mark '+(ans.selections[i]===pair.r?'ok':'bad'), text: ans.selections[i]===pair.r ? '✓ correcto' : ('✗ correcta: '+pair.r)}) : null)
      ]));
      var sel = el('select',{class:'match-sel', id:'match-'+q.id+'-'+i});
      sel.disabled = !!ans.checked;
      sel.appendChild(el('option',{value:'', text:'Selecciona...'}));
      q.runtimePool.forEach(function(opt){
        var o = el('option',{value:opt, text:opt});
        if(ans.selections[i]===opt) o.selected=true;
        sel.appendChild(o);
      });
      if(!ans.checked){
        sel.addEventListener('change', function(){
          ans.selections[i] = sel.value || null;
          var allFilled = q.runtimePairs.every(function(p,idx){ return !!ans.selections[idx]; });
          checkBtnM.disabled = !allFilled;
          renderPalette();
        });
      }
      row.appendChild(sel);
      body.appendChild(row);
    });
    if(!ans.checked){
      checkBtnM.disabled = !q.runtimePairs.every(function(p,idx){ return !!ans.selections[idx]; });
      checkBtnM.addEventListener('click', function(){ ans.checked=true; renderQuestion(); renderPalette(); });
      footer.appendChild(checkBtnM);
    } else {
      var stm = questionScore(q,ans).status;
      footer.appendChild(el('div',{class:'feedback-panel '+stm},[
        el('div',{class:'fb-title', text:feedbackTitle(stm)}),
        el('div',{class:'fb-explain', text:q.explain})
      ]));
      footer.appendChild(el('button',{class:'next-btn', text: state.index===state.order.length-1 ? (state.mode==='retry'?'Terminar reintento':'Finalizar examen') : 'Siguiente →', onclick:goNext}));
    }
  }

  // ---- DIAGRAM ---- (completar imagen: triángulo CIA o capas de defensa)
  else if(q.type==='diagram'){
    if(!ans.selections) ans.selections = {};
    var checkBtnD = el('button',{class:'check-btn', text:'Comprobar respuestas'});
    var dwrap = el('div',{class:'diagram-wrap'});

    function buildSelect(slot){
      var sel = el('select',{class:'diagram-sel', id:'diag-'+q.id+'-'+slot.key});
      sel.disabled = !!ans.checked;
      sel.appendChild(el('option',{value:'', text:'—'}));
      q.runtimePool.forEach(function(opt){
        var o = el('option',{value:opt, text:opt});
        if(ans.selections[slot.key]===opt) o.selected=true;
        sel.appendChild(o);
      });
      if(!ans.checked){
        sel.addEventListener('change', function(){
          ans.selections[slot.key] = sel.value || null;
          var allFilled = q.slots.every(function(s){ return !!ans.selections[s.key]; });
          checkBtnD.disabled = !allFilled;
          renderPalette();
        });
      }
      return sel;
    }
    function mark(slot){
      if(!ans.checked) return null;
      var ok = ans.selections[slot.key]===slot.correct;
      return el('span',{class:'row-mark '+(ok?'ok':'bad'), text: ok? '✓' : ('✗ '+slot.correct)});
    }

    if(q.diagramKind==='triangle'){
      var box = el('div',{class:'tri-box'});
      box.appendChild(el('div',{class:'tri-shape'}));
      q.slots.forEach(function(slot){
        var dot = el('div',{class:'tri-dot'});
        if(slot.pos==='top') dot.style.cssText='top:4%; left:50%;';
        if(slot.pos==='bl') dot.style.cssText='top:96%; left:4%;';
        if(slot.pos==='br') dot.style.cssText='top:96%; left:96%;';
        box.appendChild(dot);
        var selWrap = el('div',{class:'tri-sel-wrap '+slot.pos});
        selWrap.appendChild(buildSelect(slot));
        var m = mark(slot); if(m) selWrap.appendChild(m);
        box.appendChild(selWrap);
      });
      dwrap.appendChild(box);
    } else if(q.diagramKind==='layers'){
      var layers = el('div',{class:'layers'});
      q.slots.forEach(function(slot){
        var layerCls = 'layer';
        if(ans.checked) layerCls += (ans.selections[slot.key]===slot.correct ? ' row-correct' : ' row-incorrect');
        var layer = el('div',{class:layerCls});
        layer.appendChild(el('span',{class:'lbl', text:slot.label}));
        layer.appendChild(buildSelect(slot));
        var m2 = mark(slot); if(m2) layer.appendChild(m2);
        layers.appendChild(layer);
      });
      dwrap.appendChild(layers);
    }
    body.appendChild(dwrap);

    if(!ans.checked){
      checkBtnD.disabled = !q.slots.every(function(s){ return !!ans.selections[s.key]; });
      checkBtnD.addEventListener('click', function(){ ans.checked=true; renderQuestion(); renderPalette(); });
      footer.appendChild(checkBtnD);
    } else {
      var std = questionScore(q,ans).status;
      footer.appendChild(el('div',{class:'feedback-panel '+std},[
        el('div',{class:'fb-title', text:feedbackTitle(std)}),
        el('div',{class:'fb-explain', text:q.explain})
      ]));
      footer.appendChild(el('button',{class:'next-btn', text: state.index===state.order.length-1 ? (state.mode==='retry'?'Terminar reintento':'Finalizar examen') : 'Siguiente →', onclick:goNext}));
    }
  }

  // ---- CONNECT ---- (tocar un término de la izquierda y luego su concepto en la derecha)
  else if(q.type==='connect'){
    if(!ans.selections) ans.selections = {};
    var connPalette = ['--t-cia','--t-avr','--t-ia','--t-hackers','--t-leyes','--t-eh'];
    function connColor(ci){ return 'var('+connPalette[ci%connPalette.length]+')'; }
    // Devuelve el índice izquierdo que ya tiene unido este texto de la derecha (o null).
    function ownerOf(rightText){
      var found=null;
      Object.keys(ans.selections).forEach(function(k){ if(ans.selections[k]===rightText) found=Number(k); });
      return found;
    }

    body.appendChild(el('div',{class:'connect-hint', text: ans.checked ? 'Resultado de tus uniones:' : 'Toca un término de la izquierda y luego su concepto en la derecha para unirlos.'}));

    var cwrap = el('div',{class:'connect-wrap'});
    var colL = el('div',{class:'connect-col'});
    var colR = el('div',{class:'connect-col'});

    q.runtimePairs.forEach(function(pair, i){
      var isArmed = ans.armedLeft===i && !ans.checked;
      var isPaired = ans.selections[i]!=null;
      var lbtn = el('button',{class:'conn-btn'+(isArmed?' armed':'')},[ document.createTextNode(pair.l) ]);
      if(ans.checked){
        lbtn.classList.add('locked');
        var okl = ans.selections[i]===pair.r;
        lbtn.classList.add(okl?'correct-answer':'wrong-answer');
        lbtn.appendChild(el('span',{class:'conn-mark', text: okl ? '✓' : ('✗ correcta: '+pair.r)}));
      } else {
        if(isPaired && !isArmed){
          lbtn.style.borderColor = connColor(i);
          lbtn.style.background = 'color-mix(in srgb, '+connColor(i)+' 20%, var(--surface-2))';
        }
        lbtn.addEventListener('click', function(){
          ans.armedLeft = (ans.armedLeft===i) ? null : i; // tocar de nuevo cancela la selección
          renderQuestion();
        });
      }
      colL.appendChild(lbtn);
    });

    q.runtimePool.forEach(function(rightText){
      var owner = ownerOf(rightText);
      var rbtn = el('button',{class:'conn-btn'},[ document.createTextNode(rightText) ]);
      if(ans.checked){
        rbtn.classList.add('locked');
        var okr = owner!=null && q.runtimePairs[owner].r===rightText;
        rbtn.classList.add(okr?'correct-answer':'wrong-answer');
      } else {
        if(owner!=null){
          rbtn.style.borderColor = connColor(owner);
          rbtn.style.background = 'color-mix(in srgb, '+connColor(owner)+' 20%, var(--surface-2))';
        }
        rbtn.addEventListener('click', function(){
          if(ans.armedLeft==null) return; // primero hay que tocar un término de la izquierda
          var prevOwner = ownerOf(rightText);
          if(prevOwner!=null) delete ans.selections[prevOwner]; // libera la unión previa de este concepto
          ans.selections[ans.armedLeft] = rightText;
          ans.armedLeft = null;
          renderQuestion(); renderPalette();
        });
      }
      colR.appendChild(rbtn);
    });

    cwrap.appendChild(colL); cwrap.appendChild(colR);
    body.appendChild(cwrap);

    if(!ans.checked){
      var checkBtnC = el('button',{class:'check-btn', text:'Comprobar'});
      checkBtnC.disabled = Object.keys(ans.selections).length < q.runtimePairs.length;
      checkBtnC.addEventListener('click', function(){ ans.checked=true; ans.armedLeft=null; renderQuestion(); renderPalette(); });
      footer.appendChild(checkBtnC);
    } else {
      var stc = questionScore(q,ans).status;
      footer.appendChild(el('div',{class:'feedback-panel '+stc},[
        el('div',{class:'fb-title', text:feedbackTitle(stc)}),
        el('div',{class:'fb-explain', text:q.explain})
      ]));
      footer.appendChild(el('button',{class:'next-btn', text: state.index===state.order.length-1 ? (state.mode==='retry'?'Terminar reintento':'Finalizar examen') : 'Siguiente →', onclick:goNext}));
    }
  }

  var modeLbl = state.mode==='retry' ? 'Reintento · Pregunta ' : 'Pregunta ';
  document.getElementById('progress-txt').textContent = modeLbl+(state.index+1)+' / '+state.order.length;
  var answeredN = state.order.filter(function(x){ return getStatus(x)!=='unanswered'; }).length;
  var pct = state.order.length ? Math.round(answeredN/state.order.length*100) : 0;
  document.getElementById('progress-fill').style.width = pct+'%';
  document.getElementById('progress-bar').setAttribute('aria-valuenow', String(pct));
  document.getElementById('btn-prev').disabled = state.index===0;
}

document.getElementById('btn-prev').addEventListener('click', function(){
  if(state.index>0){ state.index--; renderQuestion(); renderPalette(); }
});
document.getElementById('btn-skip').addEventListener('click', goNext);
document.getElementById('btn-finish-top').addEventListener('click', function(){
  if(confirm('¿Deseas terminar aquí?')) finishExam();
});
document.getElementById('btn-start').addEventListener('click', startExam);

// ---------- historial (localStorage) y gráficas ----------
var HIST_KEY = 'simulador:hist:' + TOPICS.map(function(t){return t.id;}).join('-');
function loadHistory(){
  try{ var a = JSON.parse(localStorage.getItem(HIST_KEY)||'[]'); return Array.isArray(a)?a:[]; }catch(e){ return []; }
}
function saveHistory(list){ try{ localStorage.setItem(HIST_KEY, JSON.stringify(list.slice(-30))); }catch(e){} }
function countStatuses(){
  var c = {correct:0, partial:0, incorrect:0, unanswered:0};
  ALL_IDS.forEach(function(id){ c[getStatus(id)]++; });
  return c;
}
// Guarda el intento completo recién terminado para la gráfica de historial.
function saveAttempt(){
  var s = computeScores(), c = countStatuses();
  var list = loadHistory();
  list.push({t:Date.now(), score:s.overall, correct:c.correct, partial:c.partial, incorrect:c.incorrect, blank:c.unanswered, secs:120*60-state.timeLeft});
  saveHistory(list);
}

var SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs, children){
  var e = document.createElementNS(SVGNS, tag);
  if(attrs){ for(var k in attrs){ if(k==='text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); } }
  (children||[]).forEach(function(c){ if(c) e.appendChild(c); });
  return e;
}
function fmtDur(sec){ sec=Math.round(sec); var m=Math.floor(sec/60), r=sec%60; return m+':'+(r<10?'0':'')+r; }
function bandColor(pct){ return pct>=70 ? 'var(--success)' : (pct>=50 ? 'var(--warning)' : 'var(--danger)'); }

// Dona de aciertos / parciales / errores / en blanco. Cada segmento lleva su cifra en la leyenda.
function renderDonut(wrap, legend, c){
  wrap.innerHTML=''; legend.innerHTML='';
  var total = ALL_IDS.length;
  var parts = [
    {k:'correct', label:'Correctas', color:'var(--success)'},
    {k:'partial', label:'Parciales', color:'var(--warning)'},
    {k:'incorrect', label:'Incorrectas', color:'var(--danger)'},
    {k:'unanswered', label:'Sin responder', color:'var(--border-strong)'}
  ];
  var svg = sv('svg',{viewBox:'0 0 42 42', role:'img', 'aria-label':'Distribución de respuestas: '+parts.map(function(p){return c[p.k]+' '+p.label.toLowerCase();}).join(', ')});
  svg.appendChild(sv('circle',{cx:21, cy:21, r:15.9155, fill:'none', stroke:'var(--track)', 'stroke-width':5}));
  var offset = 0;
  parts.forEach(function(p){
    var len = total ? c[p.k]/total*100 : 0;
    if(len>0) svg.appendChild(sv('circle',{cx:21, cy:21, r:15.9155, fill:'none', stroke:p.color, 'stroke-width':5, 'stroke-dasharray':len+' '+(100-len), 'stroke-dashoffset':String(-offset)}));
    offset += len;
    legend.appendChild(el('li',{},[
      el('span',{},[ el('i',{style:'background:'+p.color}), document.createTextNode(p.label) ]),
      el('b',{text:String(c[p.k])})
    ]));
  });
  wrap.appendChild(svg);
}

// Barras por tema: color por banda de desempeño, cifra exacta y marca de meta en 70 %.
function renderTopicBars(list, s){
  list.innerHTML='';
  TOPICS.forEach(function(t){
    var pct = s.topicPct[t.id], n=0, ok=0;
    QUESTION_BANK.forEach(function(q){ if(q.topic===t.id){ n++; if(getStatus(q.id)==='correct') ok++; } });
    list.appendChild(el('div',{class:'bar-row'},[
      el('div',{class:'bar-top'},[
        el('span',{text:t.name}),
        el('span',{class:'pct'},[ document.createTextNode(pct+'%'), el('span',{class:'cnt', text:ok+'/'+n}) ])
      ]),
      el('div',{class:'bar-track', role:'img', 'aria-label':t.name+': '+pct+' por ciento'},[
        el('div',{class:'bar-fill', style:'width:'+pct+'%; background:'+bandColor(pct)+';'}),
        el('span',{class:'bar-target', style:'left:70%'})
      ])
    ]));
  });
}

// Tiempo por pregunta: una barra por pregunta en el orden en que se presentó, con el promedio.
function renderTimeChart(wrap){
  wrap.innerHTML='';
  var ids = state.order, vals = ids.map(function(id){ return state.qTime[id]||0; });
  var sum = vals.reduce(function(a,b){return a+b;},0);
  if(state.mode!=='exam' || !ids.length || sum<1){
    wrap.appendChild(el('div',{class:'chart-empty', text:'El tiempo por pregunta se mide durante un examen completo.'})); return;
  }
  var avg = sum/ids.length, max = Math.max.apply(null, vals);
  var top = Math.max(10, Math.ceil(max/10)*10);
  var W=520, H=190, L=34, R=6, T=8, B=26, iw=W-L-R, ih=H-T-B, bw=iw/ids.length;
  var svg = sv('svg',{class:'chart', viewBox:'0 0 '+W+' '+H, role:'img', 'aria-label':'Tiempo por pregunta. Promedio '+fmtDur(avg)+'.'});
  [0,0.5,1].forEach(function(f){
    var y = T+ih-ih*f;
    svg.appendChild(sv('line',{class:f===0?'axis':'grid', x1:L, x2:W-R, y1:y, y2:y}));
    svg.appendChild(sv('text',{x:L-6, y:y+4, 'text-anchor':'end', text:String(Math.round(top*f))}));
  });
  var colorFor = {correct:'var(--success)', partial:'var(--warning)', incorrect:'var(--danger)', unanswered:'var(--border-strong)'};
  vals.forEach(function(v,i){
    var h = Math.max(1, v/top*ih), x = L+i*bw+bw*0.12;
    var st = getStatus(ids[i]);
    svg.appendChild(sv('rect',{x:x, y:T+ih-h, width:Math.max(1,bw*0.76), height:h, rx:1.5, fill:colorFor[st]},[ sv('title',{text:'Pregunta '+(i+1)+': '+fmtDur(v)+' · '+statusLabel(st)}) ]));
  });
  var ya = T+ih-avg/top*ih;
  svg.appendChild(sv('line',{class:'avg', x1:L, x2:W-R, y1:ya, y2:ya}));
  svg.appendChild(sv('text',{x:L, y:H-8, text:'1'}));
  svg.appendChild(sv('text',{x:W-R, y:H-8, 'text-anchor':'end', text:String(ids.length)}));
  svg.appendChild(sv('text',{x:(L+W-R)/2, y:H-8, 'text-anchor':'middle', text:'Pregunta'}));
  wrap.appendChild(svg);
  wrap.appendChild(el('div',{class:'chart-key'},[
    el('span',{},[el('i',{style:'background:var(--success)'}), document.createTextNode('Correcta')]),
    el('span',{},[el('i',{style:'background:var(--warning)'}), document.createTextNode('Parcial')]),
    el('span',{},[el('i',{style:'background:var(--danger)'}), document.createTextNode('Incorrecta')]),
    el('span',{},[el('i',{style:'background:var(--border-strong)'}), document.createTextNode('Sin responder')]),
    el('span',{},[document.createTextNode('- - Promedio')])
  ]));
  var slow = vals.map(function(v,i){return {v:v,i:i};}).sort(function(a,b){return b.v-a.v;}).slice(0,3);
  wrap.appendChild(el('div',{class:'stat-line'},[
    el('span',{},[ document.createTextNode('Promedio '), el('b',{text:fmtDur(avg)}) ]),
    el('span',{},[ document.createTextNode('Total '), el('b',{text:fmtDur(sum)}) ])
  ]));
  var sl = el('p',{class:'slow-list'}); sl.appendChild(document.createTextNode('Más lentas: '));
  slow.forEach(function(x,k){ if(k) sl.appendChild(document.createTextNode(', ')); sl.appendChild(el('b',{text:'#'+(x.i+1)+' ('+fmtDur(x.v)+')'})); });
  wrap.appendChild(sl);
}

// Historial: línea de calificación por intento completo, guardada en este navegador.
function renderHistoryChart(wrap, withClear){
  wrap.innerHTML='';
  var h = loadHistory();
  if(!h.length){
    wrap.appendChild(el('div',{class:'chart-empty', text:'Aún no hay intentos guardados. Termina un examen completo y aparecerá aquí tu evolución.'})); return;
  }
  var W=520, H=190, L=34, R=14, T=10, B=26, iw=W-L-R, ih=H-T-B, n=h.length;
  var svg = sv('svg',{class:'chart', viewBox:'0 0 '+W+' '+H, role:'img', 'aria-label':'Historial de calificaciones: '+h.map(function(a){return a.score+'%';}).join(', ')});
  [0,50,100].forEach(function(v){
    var y = T+ih-ih*v/100;
    svg.appendChild(sv('line',{class:v===0?'axis':'grid', x1:L, x2:W-R, y1:y, y2:y}));
    svg.appendChild(sv('text',{x:L-6, y:y+4, 'text-anchor':'end', text:v+'%'}));
  });
  var ty = T+ih-ih*0.7;
  svg.appendChild(sv('line',{class:'avg', x1:L, x2:W-R, y1:ty, y2:ty}));
  var pts = h.map(function(a,i){ return {x: n===1 ? L+iw/2 : L+iw*i/(n-1), y: T+ih-ih*a.score/100, a:a, i:i}; });
  if(n>1){
    svg.appendChild(sv('path',{class:'area', d:'M'+pts[0].x+' '+(T+ih)+' '+pts.map(function(p){return 'L'+p.x+' '+p.y;}).join(' ')+' L'+pts[n-1].x+' '+(T+ih)+' Z'}));
    svg.appendChild(sv('polyline',{class:'line', points:pts.map(function(p){return p.x+','+p.y;}).join(' ')}));
  }
  pts.forEach(function(p){
    var d = new Date(p.a.t);
    svg.appendChild(sv('circle',{class:'pt'+(p.i===n-1?' last':''), cx:p.x, cy:p.y, r:4},[ sv('title',{text:'Intento '+(p.i+1)+': '+p.a.score+'% · '+d.toLocaleDateString('es-MX')+' · '+p.a.correct+' correctas'}) ]));
  });
  svg.appendChild(sv('text',{x:pts[0].x, y:H-8, 'text-anchor':n===1?'middle':'start', text:'Intento 1'}));
  if(n>1) svg.appendChild(sv('text',{x:pts[n-1].x, y:H-8, 'text-anchor':'end', text:'Intento '+n}));
  wrap.appendChild(svg);
  var best = Math.max.apply(null, h.map(function(a){return a.score;}));
  var last = h[n-1].score, prev = n>1 ? h[n-2].score : null;
  var stats = el('div',{class:'stat-line'},[
    el('span',{},[ document.createTextNode('Intentos '), el('b',{text:String(n)}) ]),
    el('span',{},[ document.createTextNode('Mejor '), el('b',{text:best+'%'}) ]),
    el('span',{},[ document.createTextNode('Último '), el('b',{text:last+'%'+(prev===null?'':(last>=prev?' (+':' (')+(last-prev)+')')}) ])
  ]);
  wrap.appendChild(stats);
  if(withClear){
    var clr = el('button',{class:'linkbtn', text:'Borrar historial'});
    clr.addEventListener('click', function(){ if(confirm('¿Borrar el historial de intentos de este navegador?')){ saveHistory([]); renderHistoryChart(wrap, true); } });
    wrap.appendChild(clr);
  }
}


// Barras horizontales genéricas: [{label, pct, detail}] con banda de color y meta del 70 %.
function renderBandBars(wrap, rows){
  wrap.innerHTML='';
  rows.forEach(function(r){
    wrap.appendChild(el('div',{class:'bar-row'},[
      el('div',{class:'bar-top'},[ el('span',{text:r.label}), el('span',{class:'pct'},[ document.createTextNode(r.pct+'%'), el('span',{class:'cnt', text:r.detail}) ]) ]),
      el('div',{class:'bar-track', role:'img', 'aria-label':r.label+': '+r.pct+' por ciento'},[
        el('div',{class:'bar-fill', style:'width:'+r.pct+'%; background:'+bandColor(r.pct)+';'}),
        el('span',{class:'bar-target', style:'left:70%'})
      ])
    ]));
  });
}

// Aciertos por tipo de pregunta (opción múltiple, verdadero/falso, relacionar...).
function renderTypeChart(wrap){
  var names = {mc:'Opción múltiple', vf:'Verdadero / Falso', match:'Relacionar columnas', fill:'Completar', vf_group:'V / F por incisos', fill_group:'Completar por incisos', connect:'Conectar', diagram:'Diagrama', open:'Abiertas'};
  var acc = {}, order = [];
  ALL_IDS.forEach(function(id){
    var t = state.qById[id].type;
    if(!acc[t]){ acc[t]={sum:0,n:0,ok:0}; order.push(t); }
    acc[t].n++; acc[t].sum += questionScore(state.qById[id], state.answers[id]).score;
    if(getStatus(id)==='correct') acc[t].ok++;
  });
  renderBandBars(wrap, order.map(function(t){ return {label:names[t]||t, pct:Math.round(acc[t].sum/acc[t].n*100), detail:acc[t].ok+'/'+acc[t].n}; }));
  wrap.appendChild(el('div',{class:'chart-key'},[ el('span',{text:'La marca vertical indica la meta del 70 %.'}) ]));
}

// Aciertos acumulados: % de correctas sobre las preguntas vistas hasta cada posición.
function renderCumulativeChart(wrap){
  wrap.innerHTML='';
  var ids = state.order, n = ids.length;
  if(state.mode!=='exam' || !n){ wrap.appendChild(el('div',{class:'chart-empty', text:'Disponible tras un examen completo.'})); return; }
  var W=520, H=190, L=34, R=10, T=10, B=26, iw=W-L-R, ih=H-T-B, ok=0, pts=[];
  ids.forEach(function(id,i){ if(getStatus(id)==='correct') ok++; pts.push({x:L+iw*(n===1?0.5:i/(n-1)), y:T+ih-ih*(ok/(i+1)), v:Math.round(ok/(i+1)*100), i:i}); });
  var svg = sv('svg',{class:'chart', viewBox:'0 0 '+W+' '+H, role:'img', 'aria-label':'Porcentaje de aciertos acumulado durante el examen. Final '+pts[n-1].v+' por ciento.'});
  [0,50,100].forEach(function(v){ var y=T+ih-ih*v/100; svg.appendChild(sv('line',{class:v===0?'axis':'grid', x1:L, x2:W-R, y1:y, y2:y})); svg.appendChild(sv('text',{x:L-6, y:y+4, 'text-anchor':'end', text:v+'%'})); });
  var ty=T+ih-ih*0.7; svg.appendChild(sv('line',{class:'avg', x1:L, x2:W-R, y1:ty, y2:ty}));
  svg.appendChild(sv('path',{class:'area', d:'M'+pts[0].x+' '+(T+ih)+' '+pts.map(function(p){return 'L'+p.x+' '+p.y;}).join(' ')+' L'+pts[n-1].x+' '+(T+ih)+' Z'}));
  svg.appendChild(sv('polyline',{class:'line', points:pts.map(function(p){return p.x+','+p.y;}).join(' ')}));
  svg.appendChild(sv('circle',{class:'pt last', cx:pts[n-1].x, cy:pts[n-1].y, r:4},[ sv('title',{text:'Final: '+pts[n-1].v+'%'}) ]));
  svg.appendChild(sv('text',{x:L, y:H-8, text:'1'})); svg.appendChild(sv('text',{x:W-R, y:H-8, 'text-anchor':'end', text:String(n)})); svg.appendChild(sv('text',{x:(L+W-R)/2, y:H-8, 'text-anchor':'middle', text:'Pregunta'}));
  wrap.appendChild(svg);
  wrap.appendChild(el('div',{class:'stat-line'},[ el('span',{},[ document.createTextNode('Al final '), el('b',{text:pts[n-1].v+'%'}) ]), el('span',{},[ document.createTextNode('A la mitad '), el('b',{text:pts[Math.floor(n/2)-1>=0?Math.floor(n/2)-1:0].v+'%'}) ]) ]));
}

// Tiempo medio por tema (segundos por pregunta), con barras proporcionales al tema más lento.
function renderTopicTime(wrap){
  wrap.innerHTML='';
  var rows = TOPICS.map(function(t){
    var ids = ALL_IDS.filter(function(id){ return state.qById[id].topic===t.id; });
    var sum = ids.reduce(function(a,id){ return a+(state.qTime[id]||0); },0);
    return {t:t, avg: ids.length? sum/ids.length : 0};
  });
  var max = Math.max.apply(null, rows.map(function(r){return r.avg;})) || 1;
  rows.forEach(function(r){
    wrap.appendChild(el('div',{class:'bar-row'},[
      el('div',{class:'bar-top'},[ el('span',{text:r.t.name}), el('span',{class:'pct', text:fmtDur(r.avg)}) ]),
      el('div',{class:'bar-track', role:'img', 'aria-label':r.t.name+': '+fmtDur(r.avg)+' por pregunta'},[ el('div',{class:'bar-fill', style:'width:'+Math.max(1,Math.round(r.avg/max*100))+'%; background:var(--accent);'}) ])
    ]));
  });
}

// ---------- results ----------

// Detiene el temporizador (si corría) y pasa a la pantalla de resultados.
function finishExam(){
  if(state.mode==='retry'){
    var total=state.order.length, correct=0;
    state.order.forEach(function(id){ if(getStatus(id)==='correct') correct++; });
    state.lastRetryStats = {correct:correct, total:total};
  } else {
    state.lastRetryStats = null;
  }
  flushTime(null);
  if(state.timerId){ clearInterval(state.timerId); state.timerId=null; }
  if(state.mode==='exam') saveAttempt();
  showScreen('results');
  renderResults();
}

// Calcula el % general y el % por tema, usando el intento más reciente de cada pregunta.
function computeScores(){
  var perTopic = {};
  TOPICS.forEach(function(t){ perTopic[t.id] = {sum:0,count:0}; });
  var totalSum=0;
  ALL_IDS.forEach(function(id){
    var q = state.qById[id];
    var r = questionScore(q, state.answers[id]);
    var topic = QUESTION_BANK.find(function(x){return x.id===id;}).topic;
    perTopic[topic].sum += r.score; perTopic[topic].count += 1;
    totalSum += r.score;
  });
  var topicPct = {};
  TOPICS.forEach(function(t){ var p=perTopic[t.id]; topicPct[t.id] = p.count? Math.round((p.sum/p.count)*100) : 0; });
  return {overall: Math.round((totalSum/ALL_IDS.length)*100), topicPct: topicPct};
}
function scoreMessage(pct){
  if(pct>=85) return 'Excelente dominio del temario. Sigue así.';
  if(pct>=70) return 'Buen desempeño. Repasa los temas con menor puntaje.';
  if(pct>=50) return 'Vas en camino, pero conviene reforzar varios temas.';
  return 'Necesitas repasar el temario con más profundidad antes del examen real.';
}

// Dibuja el resultado: puntaje general, barra "Reintentar falladas", desglose por tema y revisión.
function renderResults(){
  var s = computeScores();

  var banner = document.getElementById('retry-banner');
  if(state.lastRetryStats){
    banner.hidden = false;
    banner.textContent = 'Reintento terminado: acertaste '+state.lastRetryStats.correct+' de '+state.lastRetryStats.total+' esta vez.';
  } else banner.hidden = true;

  var big = document.getElementById('score-big');
  big.textContent = s.overall+'%';
  big.style.color = bandColor(s.overall);
  document.getElementById('score-msg').textContent = scoreMessage(s.overall);
  document.getElementById('score-sub').textContent = ALL_IDS.length+' preguntas · se toma tu intento más reciente de cada una.';
  renderDonut(document.getElementById('donut-wrap'), document.getElementById('legend'), countStatuses());

  var failed = ALL_IDS.filter(isFailed);
  var ctaWrap = document.getElementById('retry-cta-wrap');
  ctaWrap.innerHTML='';
  if(failed.length>0){
    var cta = el('div',{class:'retry-cta'},[
      el('div',{class:'rc-text'},[
        el('div',{class:'rc-num', text:String(failed.length)}),
        el('div',{class:'rc-lbl', text: failed.length===1 ? 'pregunta pendiente por dominar' : 'preguntas pendientes por dominar'})
      ])
    ]);
    var rbtn = el('button',{class:'retry-btn', text:'Reintentar solo las falladas ('+failed.length+')'});
    rbtn.addEventListener('click', function(){ startRetry(failed); });
    cta.appendChild(rbtn);
    ctaWrap.appendChild(cta);
  } else {
    ctaWrap.appendChild(el('div',{class:'retry-cta done'},[
      el('div',{class:'rc-text'},[
        el('div',{class:'rc-num', text:'0'}),
        el('div',{class:'rc-lbl', text:'preguntas pendientes: dominas todo el temario.'})
      ])
    ]));
  }

  renderTopicBars(document.getElementById('bars-list'), s);
  document.getElementById('time-panel').hidden = state.mode!=='exam';
  renderTimeChart(document.getElementById('time-chart'));
  renderHistoryChart(document.getElementById('hist-chart'), false);
  document.getElementById('cum-panel').hidden = false;
  renderCumulativeChart(document.getElementById('cum-chart'));
  renderTypeChart(document.getElementById('type-chart'));
  document.getElementById('tt-panel').hidden = state.mode!=='exam';
  if(state.mode==='exam') renderTopicTime(document.getElementById('tt-chart'));

  renderReview();
}

function statusLabel(st){ return {correct:'Correcta', incorrect:'Incorrecta', partial:'Parcial', unanswered:'Sin responder'}[st] || st; }

// Lista todas las preguntas agrupadas por tema, con tu respuesta, la correcta y la explicación.
function renderReview(){
  var list = document.getElementById('review-list'); list.innerHTML='';
  var currentTopic = null;

  QUESTION_BANK.forEach(function(orig){
    var q = state.qById[orig.id];
    var t = topicOf(q.topic);
    if(currentTopic!==t.id){
      currentTopic = t.id;
      list.appendChild(el('div',{class:'review-topic-h'},[ el('span',{class:'dot', style:'background:var('+t.color+')'}), el('span',{text:t.name}) ]));
    }
    var ans = state.answers[q.id] || {};
    var r = questionScore(q, ans);

    var card = el('div',{class:'rcard'});
    card.appendChild(el('div',{class:'rcard-top'},[
      el('div',{class:'rprompt', text:q.prompt}),
      el('span',{class:'rstatus '+r.status, text:statusLabel(r.status)})
    ]));

    if(q.type==='mc' || q.type==='vf'){
      var yourTxt = ans.checked && ans.selected!=null ? q.runtimeOptions[ans.selected] : '(sin responder)';
      card.appendChild(el('div',{class:'ranswer'},[
        document.createTextNode('Tu respuesta: '+yourTxt+'.'), el('br'),
        document.createTextNode('Respuesta correcta: '), el('b',{text:q.runtimeOptions[q.runtimeCorrect]})
      ]));
    } else if(q.type==='fill'){
      var yourTxt2 = ans.checked && ans.text ? ans.text : '(sin responder)';
      card.appendChild(el('div',{class:'ranswer'},[
        document.createTextNode('Tu respuesta: '+yourTxt2+'.'), el('br'),
        document.createTextNode('Respuesta correcta: '), el('b',{text:q.answers[0]})
      ]));
    } else if(q.type==='match' || q.type==='diagram' || q.type==='connect'){
      var slots = q.type==='diagram' ? q.slots : q.runtimePairs;
      var box = el('div',{class:'ranswer'});
      slots.forEach(function(sdef, i){
        var key = q.type==='diagram' ? sdef.key : i;
        var leftLabel = q.type==='diagram' ? sdef.label : sdef.l;
        var correct = q.type==='diagram' ? sdef.correct : sdef.r;
        var chosen = ans.checked && ans.selections ? ans.selections[key] : null;
        var ok = chosen===correct;
        var line = document.createElement('div');
        line.style.marginBottom='4px';
        line.innerHTML = '<b>'+leftLabel+':</b> '+(chosen? chosen : '(sin responder)')+(ok? ' ✓' : ' — correcta: '+correct);
        box.appendChild(line);
      });
      card.appendChild(box);
    } else if(q.type==='vf_group'){
      var vfBox=el('div',{class:'ranswer'});
      q.statements.forEach(function(item,i){
        var answered=ans.checked && hasSelection(ans,i);
        var chosen=answered?ans.selections[i]:null;
        var ok=answered && chosen===item.answer;
        vfBox.appendChild(el('div',{class:'review-group-line'},[
          el('b',{text:item.text}), el('br'),
          document.createTextNode('Tu respuesta: '+(answered?(chosen?'Verdadero':'Falso'):'(sin responder)')+(ok?' ✓':' — correcta: '+(item.answer?'Verdadero':'Falso')))
        ]));
      });
      card.appendChild(vfBox);
    } else if(q.type==='fill_group'){
      var fillBox=el('div',{class:'ranswer'});
      q.items.forEach(function(item,i){
        var chosen=ans.checked && ans.selections?ans.selections[i]:null;
        var ok=chosen===item.answer;
        fillBox.appendChild(el('div',{class:'review-group-line'},[
          el('b',{text:String(i+1)+'. '+item.text}), el('br'),
          document.createTextNode('Tu respuesta: '+(chosen||'(sin responder)')+(ok?' ✓':' — correcta: '+item.answer))
        ]));
      });
      card.appendChild(fillBox);
    } else if(q.type==='open'){
      card.appendChild(el('div',{class:'ranswer'},[
        document.createTextNode('Tu respuesta:'), el('br'),
        document.createTextNode(ans.text && ans.text.trim() ? ans.text : '(sin responder)')
      ]));
      card.appendChild(el('div',{class:'ranswer'},[ el('b',{text:'Respuesta modelo: '}), document.createTextNode(q.model) ]));
      if(ans.checked){
        card.appendChild(el('div',{class:'ranswer'},[ document.createTextNode(ans.knewIt ? 'Marcaste: la sabía.' : 'Marcaste: no la sabía.') ]));
      }
    }

    if(q.explain) card.appendChild(el('div',{class:'rexplain', text:q.explain}));
    list.appendChild(card);
  });
}

document.getElementById('btn-restart').addEventListener('click', restart);
document.getElementById('btn-restart-2').addEventListener('click', restart);
function restart(){
  if(state.timerId){ clearInterval(state.timerId); state.timerId=null; }
  renderHistoryChart(document.getElementById('hist-start-body'), true);
  showScreen('start');
}

// ---------- arranque ----------
renderTopicChips();
renderHistoryChart(document.getElementById('hist-start-body'), true);
if(window.matchMedia && window.matchMedia('(min-width:1181px)').matches) document.getElementById('palette-toggle').setAttribute('aria-expanded','true');
showScreen('start');

})();

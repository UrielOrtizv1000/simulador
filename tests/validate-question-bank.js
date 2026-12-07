const fs=require('fs'),path=require('path'),vm=require('vm');
const bankPath=path.join(__dirname,'..','js','preguntas.js'),source=fs.readFileSync(bankPath,'utf8'),context={};
vm.createContext(context);vm.runInContext(source,context,{filename:bankPath});
const {TOPICS,QUESTION_BANK}=context;function assert(ok,msg){if(!ok)throw new Error(msg);}
assert(Array.isArray(TOPICS)&&TOPICS.length===6,'Se esperaban 6 temas');
assert(Array.isArray(QUESTION_BANK)&&QUESTION_BANK.length===52,'Se esperaban 52 preguntas');
const expectedCounts={encapsulamiento:10,herencia:9,polimorfismo:7,solid:10,sql:8,tipos:8};
assert(TOPICS.every(t=>t.id in expectedCounts),'Temas inesperados');
const topicIds=new Set(TOPICS.map(t=>t.id)),ids=new Set(),counts=new Map(TOPICS.map(t=>[t.id,0])),types={};
const supported=new Set(['mc','vf','fill','match','connect','diagram','open','vf_group','fill_group']);
assert(topicIds.size===6,'IDs de tema duplicados');
for(const q of QUESTION_BANK){
 assert(!ids.has(q.id),`ID duplicado: ${q.id}`);ids.add(q.id);assert(topicIds.has(q.topic),`Tema inválido: ${q.id}`);assert(supported.has(q.type),`Tipo inválido: ${q.id}`);
 assert(q.prompt&&q.explain,`Falta texto o explicación: ${q.id}`);assert(q.source&&q.source.file&&q.source.section,`Fuente inválida: ${q.id}`);
 counts.set(q.topic,counts.get(q.topic)+1);types[q.type]=(types[q.type]||0)+1;
 if(q.type==='mc'){assert(q.options.length===4,`${q.id}: 4 opciones`);assert(Number.isInteger(q.answerIndex)&&q.answerIndex>=0&&q.answerIndex<4,`${q.id}: answerIndex`);assert(new Set(q.options).size===4,`${q.id}: opciones duplicadas`);}
 else if(q.type==='vf')assert(typeof q.answer==='boolean',`${q.id}: V/F`);
 else if(q.type==='fill')assert(q.answers&&q.answers.length,`${q.id}: respuestas`);
 else if(q.type==='match'||q.type==='connect'){
  assert(q.pairs&&q.pairs.length>=2,`${q.id}: pares`);assert(q.pairs.every(p=>p.l&&p.r),`${q.id}: par incompleto`);
  assert(new Set(q.pairs.map(p=>p.l)).size===q.pairs.length,`${q.id}: etiquetas izquierdas duplicadas`);
  assert(new Set(q.pairs.map(p=>p.r)).size===q.pairs.length,`${q.id}: etiquetas derechas duplicadas`);
 }
 else if(q.type==='diagram'){assert(q.pool&&q.pool.length&&q.slots&&q.slots.length>=3,`${q.id}: diagrama`);assert(new Set(q.slots.map(s=>s.key)).size===q.slots.length,`${q.id}: claves duplicadas`);assert(q.slots.every(s=>s.label&&q.pool.includes(s.correct)),`${q.id}: respuesta de diagrama inválida`);}
 else if(q.type==='open')assert(q.model&&q.model.trim(),`${q.id}: modelo`);
 else if(q.type==='vf_group'){assert(q.statements&&q.statements.length===5,`${q.id}: 5 afirmaciones`);q.statements.forEach(s=>assert(s.text&&typeof s.answer==='boolean'&&s.explain,`${q.id}: afirmación`));}
 else if(q.type==='fill_group'){
  assert(q.wordBank&&q.wordBank.length===8&&q.items&&q.items.length===8,`${q.id}: bloque de 8`);
  const bank=new Set(q.wordBank);assert(bank.size===8,`${q.id}: banco sin duplicados`);
  q.items.forEach(i=>{assert(i.text&&i.answer&&i.explain,`${q.id}: frase`);assert((i.text.match(/___/g)||[]).length===1,`${q.id}: un espacio por frase`);assert(bank.has(i.answer),`${q.id}: respuesta fuera del banco`);});
  assert(new Set(q.items.map(i=>i.answer)).size===8,`${q.id}: cada término debe usarse una vez`);
 }
}
for(const [t,n] of Object.entries(expectedCounts))assert(counts.get(t)===n,`${t}: se esperaban ${n} preguntas`);
assert(!/b(Transporte|MODI)b|esquina noroeste|Cámara|FreeRTOS|IPsec|Kerberos/i.test(source),'Todavía existe contenido de una edición anterior');
for(const type of ['mc','vf','fill','connect','open','vf_group'])assert(types[type]>0,`Missing question type: ${type}`);
const index=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
assert(index.includes('Programación orientada a objetos en Python'),'Outdated landing title');
assert(index.includes('py3er-poo-1'),'Outdated bank cache key');
assert(index.includes('>52</div>')&&index.includes('>6</div>'),'Outdated displayed totals');
console.log(`Validated ${QUESTION_BANK.length} questions across ${TOPICS.length} topics.`,types);

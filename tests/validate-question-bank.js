const fs=require('fs'),path=require('path'),vm=require('vm');
const bankPath=path.join(__dirname,'..','js','preguntas.js'),source=fs.readFileSync(bankPath,'utf8'),context={};
vm.createContext(context);vm.runInContext(source,context,{filename:bankPath});
const {TOPICS,QUESTION_BANK}=context;function assert(ok,msg){if(!ok)throw new Error(msg);}
const EXPECTED_TOPICS=['dart','async','estado','arq','persist','rest','stack','errores','otros'];
assert(Array.isArray(TOPICS)&&TOPICS.length===EXPECTED_TOPICS.length,`Se esperaban ${EXPECTED_TOPICS.length} temas`);
assert(TOPICS.every((t,i)=>t.id===EXPECTED_TOPICS[i]&&t.name&&t.short&&t.color),'Temas inesperados');
assert(Array.isArray(QUESTION_BANK)&&QUESTION_BANK.length===54,'Se esperaban 54 preguntas');
const topicIds=new Set(TOPICS.map(t=>t.id)),ids=new Set(),counts=new Map(TOPICS.map(t=>[t.id,0])),types={};
const supported=new Set(['mc','vf','fill','match','connect','diagram','open','vf_group','fill_group']);
assert(topicIds.size===TOPICS.length,'IDs de tema duplicados');
for(const q of QUESTION_BANK){
 assert(!ids.has(q.id),`ID duplicado: ${q.id}`);ids.add(q.id);assert(topicIds.has(q.topic),`Tema inválido: ${q.id}`);assert(supported.has(q.type),`Tipo inválido: ${q.id}`);
 assert(q.prompt,`Falta el enunciado: ${q.id}`);assert(q.type==='open'||q.explain,`Falta la explicación: ${q.id}`);
 assert(q.source&&q.source.file&&q.source.section,`Fuente inválida: ${q.id}`);
 counts.set(q.topic,counts.get(q.topic)+1);types[q.type]=(types[q.type]||0)+1;
 if(q.type==='mc'){assert(q.options.length===4,`${q.id}: 4 opciones`);assert(new Set(q.options).size===4,`${q.id}: opciones duplicadas`);assert(Number.isInteger(q.answerIndex)&&q.answerIndex>=0&&q.answerIndex<4,`${q.id}: answerIndex`);}
 else if(q.type==='vf')assert(typeof q.answer==='boolean',`${q.id}: V/F`);
 else if(q.type==='match'){assert(Array.isArray(q.pairs)&&q.pairs.length>=4,`${q.id}: pares`);assert(new Set(q.pairs.map(p=>p.r)).size===q.pairs.length,`${q.id}: respuestas duplicadas`);}
 else assert(false,`${q.id}: tipo no usado en esta edición`);
}
for(const [topic,n] of counts)assert(n>=5,`${topic}: muy pocas preguntas (${n})`);
assert(types.mc>0&&types.vf>0&&types.match>0,'Faltan tipos de pregunta');
assert(!/\bMODI\b|transbordo|Snort|Nmap/.test(source),'Todavía existe contenido de una edición anterior');
assert(!/matr[ií]cula|Equipo \d/i.test(source),'El banco no debe incluir datos de alumnos ni equipos');
const index=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
assert(index.includes('Programación de dispositivos móviles'),'Título de portada desactualizado');
assert(index.includes('flutter-1'),'Clave de caché del banco desactualizada');
assert(index.includes('>54</span>')&&index.includes('120:00')&&index.includes('>9</span>'),'Totales de portada desactualizados');
assert(index.includes('Pregunta 1 / 54'),'Contador inicial desactualizado');
console.log(`Validated ${QUESTION_BANK.length} questions across ${TOPICS.length} topics.`,types,Object.fromEntries(counts));

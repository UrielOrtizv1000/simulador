const fs=require('fs'),path=require('path'),vm=require('vm');
const bankPath=path.join(__dirname,'..','js','preguntas.js'),source=fs.readFileSync(bankPath,'utf8'),context={};
vm.createContext(context);vm.runInContext(source,context,{filename:bankPath});
const {TOPICS,QUESTION_BANK}=context;function assert(ok,msg){if(!ok)throw new Error(msg);}
const EXPECTED_TOPICS=['dart','async','estado','arq','persist','rest','stack','errores','otros'];
assert(Array.isArray(TOPICS)&&TOPICS.length===EXPECTED_TOPICS.length,`Se esperaban ${EXPECTED_TOPICS.length} temas`);
assert(TOPICS.every((t,i)=>t.id===EXPECTED_TOPICS[i]&&t.name&&t.short&&t.color),'Temas inesperados');
assert(Array.isArray(QUESTION_BANK)&&QUESTION_BANK.length===74,'Se esperaban 74 preguntas');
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
 else if(q.type==='match'){assert(Array.isArray(q.pairs)&&q.pairs.length===8,`${q.id}: deben ser 8 pares`);assert(new Set(q.pairs.map(p=>p.r)).size===q.pairs.length,`${q.id}: respuestas duplicadas`);}
 else assert(false,`${q.id}: tipo no usado en esta edición`);
}
for(const [topic,n] of counts)assert(n>=5,`${topic}: muy pocas preguntas (${n})`);
assert(types.mc>0&&types.vf>0&&types.match>0,'Faltan tipos de pregunta');
assert(!/\bMODI\b|transbordo|Snort|Nmap/.test(source),'Todavía existe contenido de una edición anterior');
assert(!/matr[ií]cula|Equipo \d/i.test(source),'El banco no debe incluir datos de alumnos ni equipos');
const index=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
assert(index.includes('Programación de dispositivos móviles'),'Título de portada desactualizado');
assert(index.includes('js/preguntas.js?v=flutter-5'),'Clave de caché del banco desactualizada');
assert(index.includes('src="./support.js"'),'Falta el runtime del diseño (support.js)');
assert(index.includes('vendor/react.production.min.js')&&index.includes('vendor/react-dom.production.min.js'),'React debe cargarse desde vendor/ (sin CDN)');
assert(!/unpkg\.com|cdn\.jsdelivr/.test(index),'El HTML no debe depender de un CDN de scripts');
assert(fs.existsSync(path.join(__dirname,'..','support.js'))&&fs.existsSync(path.join(__dirname,'..','vendor','react.production.min.js')),'Faltan archivos del frontend');
assert(index.includes('min: 120'),'El examen debe durar 120 minutos');

// Cobertura del temario oficial del examen final: cada punto debe tener al menos 4 reactivos.
const SYLLABUS={
 'Dart y Flutter':['dart01','dart02','dart03','dart04','dart05','dart06'],
 'Programación asíncrona: Future, async, await y Stream':['async01','async02','async03','async04','async05','async06'],
 'Ciclo de vida de los widgets y manejo de estados':['estado01','estado02','estado03','estado04','estado05','estado06'],
 'Arquitectura de software y separación de responsabilidades':['arq01','arq02','arq03','arq04','arq05','arq06'],
 'Persistencia local con SharedPreferences y SQLite':['persist01','persist02','persist06','persist07','persist08','persist09','persist10'],
 'Consumo de API REST y métodos HTTP':['rest01','rest02','rest03','rest07'],
 'Serialización y deserialización de JSON':['rest04','rest05','rest08','rest09'],
 'Comunicación entre Flutter, Node.js, Express y MySQL':['stack01','stack05','stack06','stack07'],
 'Conectividad multiplataforma y CORS':['stack02','stack03','stack04','stack08','stack09'],
 'Manejo de errores y excepciones':['errores01','errores02','errores05','errores07'],
 'Concurrencia, transacciones e integridad de datos':['errores03','errores04','errores06','errores08','errores09','errores10'],
 'Uso de sensores y recursos del dispositivo':['otros01','otros02','otros07','otros08'],
 'Pruebas de software y control de versiones con Git':['otros03','otros04','otros05','otros06','otros09','otros10','otros11','otros12']
};
assert(Object.keys(SYLLABUS).length===13,'El temario debe tener 13 puntos');
for(const [item,list] of Object.entries(SYLLABUS)){
 assert(list.length>=4,`Temario con pocos reactivos: ${item}`);
 for(const id of list)assert(ids.has(id),`Reactivo inexistente en el temario (${item}): ${id}`);
}
// El examen real mezcla opción múltiple, relación de columnas y verdadero o falso (solo esos tipos).
assert(types.mc>=20&&types.vf>=10&&types.match>=8,'Faltan reactivos de algún formato del examen');
assert(Object.keys(types).every(t=>['mc','vf','match'].includes(t)),'Solo se permiten opción múltiple, V/F y relación de columnas');
console.log(`Validated ${QUESTION_BANK.length} questions across ${TOPICS.length} topics.`,types,Object.fromEntries(counts));

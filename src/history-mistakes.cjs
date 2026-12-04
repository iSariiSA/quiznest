const history=require('./ui/history-model.js');
const {databaseId}=require('./library-sqlite.cjs');
const PAGE_SIZE=30;

function repeatedMistakes(db,rawFilter,page,now=Date.now()) {
  if(!rawFilter||typeof rawFilter!=='object'||Array.isArray(rawFilter)||
    !Number.isSafeInteger(page)||page<0)throw new Error('Choose valid history filters.');
  const filter=history.filters(rawFilter);
  const [start,end]=history.bounds(filter,now);
  const conditions=[],values=[];
  for(const [value,column] of [[filter.courseId,'c.id'],[filter.unitId,'u.id'],[filter.quizId,'r.quiz_id']]){
    if(value){conditions.push(`${column}=?`);values.push(databaseId(value));}
  }
  if(filter.focus){conditions.push("COALESCE(c.focus,'unset')=?");values.push(filter.focus);}
  if(filter.unlinked)conditions.push('q.id IS NULL AND c.id IS NULL');
  if(filter.mode!=='all'){conditions.push('r.mode=?');values.push(filter.mode);}
  if(Number.isFinite(start)){conditions.push('r.completed_ms>=?');values.push(start);}
  if(Number.isFinite(end)){conditions.push('r.completed_ms<?');values.push(end);}

  const rows=db.prepare(`
    WITH responses AS (
      SELECT a.id,a.completed_ms,a.sort_order,r.question_index,r.question_key,r.correct,
        COALESCE(a.payload -> ('$.mixed.quizIds[' || r.question_index || ']'),a.quiz_id) AS quiz_id,
        a.payload -> '$.mixed.courseId' AS mixed_course_id,
        CASE WHEN json_type(a.payload,'$.exam') IS NOT NULL THEN 'exam'
             WHEN json_type(a.payload,'$.mixed') IS NOT NULL THEN 'mixed'
             WHEN a.missed_only=1 THEN 'missed'
             WHEN json_extract(a.payload,'$.focusedOnly')=1 THEN 'focused'
             ELSE 'full' END AS mode
      FROM attempts a JOIN attempt_responses r ON r.attempt_id=a.id
      WHERE r.answer_json<>'null'
    ), eligible AS (
      SELECT r.*
      FROM responses r
      LEFT JOIN quizzes q ON q.id=r.quiz_id
      LEFT JOIN units u ON u.id=q.unit_id
      LEFT JOIN courses c ON c.id=COALESCE(u.course_id,r.mixed_course_id)
      ${conditions.length?`WHERE ${conditions.join(' AND ')}`:''}
    ), totals AS (
      SELECT quiz_id, question_key, SUM(1-correct) AS mistakes, COUNT(*) AS responses
      FROM eligible
      GROUP BY quiz_id, question_key
      HAVING COUNT(DISTINCT CASE WHEN correct=0 THEN id END)>=2
    ), ranked AS (
      SELECT *, COUNT(*) OVER () AS total
      FROM totals
      ORDER BY mistakes DESC, 1.0*mistakes/responses DESC, quiz_id, question_key
      LIMIT ${PAGE_SIZE} OFFSET (SELECT MAX(0,MIN(?,(COUNT(*)-1)/${PAGE_SIZE}))*${PAGE_SIZE} FROM totals)
    )
    SELECT p.mistakes, p.responses, p.total, a.id AS attemptId, r.question_index AS questionIndex,
      a.payload -> '$.title' AS quizTitle, r.question_json -> '$.prompt' AS prompt,
      r.question_json -> '$.format' AS format
    FROM ranked p
    JOIN attempt_responses r ON (r.attempt_id,r.question_index)=(
      SELECT e.id, e.question_index
      FROM eligible e
      WHERE e.quiz_id=p.quiz_id AND e.question_key=p.question_key AND e.correct=0
      ORDER BY e.completed_ms DESC, e.sort_order DESC, e.question_index
      LIMIT 1
    )
    JOIN attempts a ON a.id=r.attempt_id
    ORDER BY p.mistakes DESC, 1.0*p.mistakes/p.responses DESC, p.quiz_id, p.question_key
  `).all(...values,page);
  const total=rows[0]?.total??0;
  return {
    total,page:Math.min(page,Math.max(0,Math.ceil(total/PAGE_SIZE)-1)),pageSize:PAGE_SIZE,
    rows:rows.map(row=>({
      attemptId:JSON.parse(row.attemptId),questionIndex:row.questionIndex,quizTitle:JSON.parse(row.quizTitle),
      prompt:JSON.parse(row.prompt),format:JSON.parse(row.format)??'text',mistakes:row.mistakes,
      responses:row.responses,rate:Math.round(row.mistakes/row.responses*100)
    }))
  };
}

module.exports={repeatedMistakes};

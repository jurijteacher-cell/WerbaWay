import type { PageBlock } from '@/lib/pages/pages';
import { Blocks } from './LessonBlocks';
import { isWriteTask, plainText } from '@/lib/write-task';
import { splitHomeworkHtml } from '@/lib/pages/homework';
import { WrittenAnswer, WrittenAnswerWatch } from './WrittenAnswer';

/**
 * Домашка з полем відповіді й AI-перевіркою під кожним письмовим завданням (Юра, 09.12.2026:
 * «усі письмові завдання перевіряються через GPT API»). Текст ріжеться на підрозділи «### »
 * (і на «---»), і під кожним шматком, де учня просять щось написати, стоїть WrittenAnswer —
 * той самий, що в лекції: чернетка, фото зошита, «Надіслати викладачеві», «Перевірити як на іспиті».
 * `written` — скільки письмових завдань розділу вже було на попередніх сторінках: ключ поля рахується
 * по всьому розділу, тож збережені раніше відповіді лишаються на місці.
 * `watch` — «Дивитися учня»: на тих самих місцях (ті самі ключі) викладач бачить відповідь учня наживо.
 */
export function HomeworkBlocks({ slug, secId, blocks, written = 0, watch }: { slug: string; secId: string; blocks: PageBlock[]; written?: number; watch?: boolean }) {
  const out: PageBlock[] = [];
  for (const b of blocks) {
    if (b.k !== 'html') {
      out.push(b);
      continue;
    }
    for (const piece of splitHomeworkHtml(b.html)) out.push({ k: 'html', html: piece });
  }
  let n = written;
  let heading = 'Praca domowa';
  return (
    <>
      {out.map((b, i) => {
        const text = b.k === 'html' ? plainText(b.html) : '';
        const h3 = b.k === 'html' ? b.html.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i) : null;
        if (h3) heading = plainText(h3[1]) || heading;
        const write = b.k === 'html' && isWriteTask(text);
        const key = write ? `${secId}~hw-w${n++}` : '';
        return (
          <div key={i}>
            <Blocks blocks={[b]} watch={watch} />
            {write &&
              (watch ? (
                <WrittenAnswerWatch slug={slug} pageKey={key} />
              ) : (
                <WrittenAnswer slug={slug} pageKey={key} title={heading} prompt={text.slice(0, 2500)} />
              ))}
          </div>
        );
      })}
    </>
  );
}

import { useState } from 'react';
import { exerciseGuide } from '../data/exerciseGuides';
import { EXERCISE_LIBRARY } from '../data/exercises';
import { Sheet } from './Sheet';

export function ExerciseGuide({ exerciseId, showCue = false }: { exerciseId: string; showCue?: boolean }) {
  const [enlarged, setEnlarged] = useState(false);
  const guide = exerciseGuide(exerciseId);
  if (!guide) return null;
  const name = EXERCISE_LIBRARY.find((e) => e.id === exerciseId)!.name;
  const photos = guide.photos;
  const frames = (large = false) => <div className={large ? 'reference-large' : 'exercise-guide__frames'}>
    {photos?.map((photo, i) => <div className="exercise-guide__frame" key={photo.src}>
      <img src={`${import.meta.env.BASE_URL}${photo.src}`} alt={`${name}: ${photo.label}`} loading="lazy" decoding="async" />
      <div className="exercise-guide__caption"><span>{i + 1}</span>{photo.label}</div>
    </div>)}
  </div>;
  return <figure className="exercise-guide" data-testid="exercise-guide" data-exercise={exerciseId}>
    {photos && <button className="reference-expand" onClick={() => setEnlarged(true)} aria-label={`Enlarge ${name} photos`}>{frames()}<span className="tiny muted">Tap to enlarge</span></button>}
    {showCue && <p className="exercise-guide__cue small">{guide.detail}</p>}
    <figcaption className="exercise-guide__muscles">
      <div><span className="muted tiny">Main muscles</span><div className="small">{guide.main.join(' · ')}</div></div>
      {guide.supporting.length > 0 && <div className="mt8"><span className="muted tiny">Also working</span><div className="small muted">{guide.supporting.join(' · ')}</div></div>}
    </figcaption>
    <div className="reference-footer">
      {photos ? <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer">Photo source ↗</a>
        : <a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} exercise proper form`)}`} target="_blank" rel="noreferrer">Find a video demonstration ↗</a>}
    </div>
    {enlarged && <Sheet title={name} onClose={() => setEnlarged(false)}>{frames(true)}<p className="small muted">{guide.detail}</p></Sheet>}
  </figure>;
}

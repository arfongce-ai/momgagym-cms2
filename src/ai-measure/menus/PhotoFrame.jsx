// ai-measure/menus/PhotoFrame.jsx
// 사진 + 뼈대를 "같은 칸"에 고정해서 보여주는 공용 틀.
//  - 바깥 칸은 항상 같은 비율(기본 3:4) → 여러 장을 놓아도 겹치거나 밀리지 않는다.
//  - 사진은 비율 그대로 칸 안에 맞춰 넣고(잘림 없음), 뼈대(SVG)는 사진과 똑같은 크기의 안쪽 박스에
//    그려서 정규화 좌표(0~1)가 사진 위 같은 지점에 놓인다.
import React, { useEffect, useState } from 'react';

export function usePhotoAspect(url) {
  const [aspect, setAspect] = useState(null);
  useEffect(() => {
    if (!url) { setAspect(null); return undefined; }
    let alive = true;
    const img = new Image();
    img.onload = () => { if (alive && img.naturalWidth && img.naturalHeight) setAspect(img.naturalWidth / img.naturalHeight); };
    img.onerror = () => { if (alive) setAspect(null); };
    img.src = url;
    return () => { alive = false; };
  }, [url]);
  return aspect;
}

/** 사진 비율(a)을 칸 비율(frame) 안에 맞춘 안쪽 박스의 위치·크기(%) */
export function fitInFrame(a, frame = 0.75) {
  const asp = Number.isFinite(a) && a > 0 ? a : frame;
  if (asp >= frame) {
    const h = (frame / asp) * 100;
    return { left: 0, top: (100 - h) / 2, width: 100, height: h };
  }
  const w = (asp / frame) * 100;
  return { left: (100 - w) / 2, top: 0, width: w, height: 100 };
}

/**
 * @param url      사진 주소(없으면 격자 배경만)
 * @param aspect   사진 가로/세로(모르면 null → 칸 비율로 가정)
 * @param children 사진과 같은 크기의 안쪽 박스 위에 얹을 것(SVG 등) — 함수면 ({aspect}) 로 호출
 */
export default function PhotoFrame({ url, aspect, frame = 0.75, opacity = 1, className = '', children, label }) {
  const own = usePhotoAspect(aspect ? null : url);
  const a = aspect || own || frame;
  const box = fitInFrame(a, frame);
  return (
    <div className={`relative w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-950 ${className}`} style={{ aspectRatio: String(frame) }}>
      <div className="absolute" style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` }}>
        {url && <img src={url} alt={label || ''} className="absolute inset-0 h-full w-full" style={{ objectFit: 'fill', opacity }} />}
        {typeof children === 'function' ? children({ aspect: a }) : children}
      </div>
    </div>
  );
}

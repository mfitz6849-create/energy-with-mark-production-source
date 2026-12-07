/* Energy With Mark approved personal biography images.
   Progressive enhancement: show figures only after source image is confirmed available.
   The page remains readable before files have been uploaded to /assets/bio/. */
(() => {
  'use strict';
  const chapter = (id) => document.getElementById(id)?.closest('.ewm-bio-chapter');
  const entries = [
    {
      chapter: 'bio-trade',
      photos: [
        {file:'about-baking-at-the-oven.webp', alt:'Mark at work handling loaves at an oven', caption:'Baking has been part of my working life for around 30 years.', main:true},
        {file:'about-freshly-baked-bread.webp', alt:'Freshly baked artisan bread in front of an oven', caption:'Attention to detail shows in the finished product.'}
      ]
    },
    {
      chapter: 'bio-preparation',
      photos: [
        {file:'about-speedway-blue-96.webp', alt:'Blue number 96 sprintcar in the workshop', caption:'The blue #96 sprintcar I built from a bare chassis and went on to race.', main:true},
        {file:'about-speedway-action-68.webp', alt:'White number 68 speedway car raising dust on a dirt track', caption:'Speedway is still part of my life. I continue to drive other racing cars.'},
        {file:'about-speedway-yellow-96.webp', alt:'Yellow number 96 sprintcar on a speedway dirt track', caption:'Another of the cars I still drive.'}
      ]
    }
  ];
  const available = async (url) => {
    try {
      const response = await fetch(url, {method:'HEAD', cache:'no-store'});
      return response.ok && (response.headers.get('content-type') || '').toLowerCase().startsWith('image/');
    } catch { return false; }
  };
  const figure = (item) => {
    const el = document.createElement('figure');
    el.className = 'ewm-bio-real-photo' + (item.main ? ' ewm-bio-real-photo-main' : '');
    const img = document.createElement('img');
    img.src = '/assets/bio/' + item.file;
    img.alt = item.alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.width = 960;
    img.height = 720;
    const caption = document.createElement('figcaption');
    caption.textContent = item.caption;
    el.append(img, caption);
    img.addEventListener('error', () => el.remove(), {once:true});
    return el;
  };
  for (const entry of entries) {
    const section = chapter(entry.chapter);
    const panel = section?.querySelector('.ewm-bio-panel');
    if (!panel) continue;
    (async () => {
      const valid = await Promise.all(entry.photos.map(async item => await available('/assets/bio/' + item.file) ? item : null));
      if (!valid.some(Boolean)) return;
      const gallery = document.createElement('div');
      gallery.className = 'ewm-bio-real-gallery';
      gallery.setAttribute('aria-label', entry.chapter === 'bio-trade' ? 'Photos from my baking life' : 'My speedway racing photos');
      for (const item of valid) if (item) gallery.appendChild(figure(item));
      if (gallery.children.length) {
        const quote = panel.querySelector('blockquote');
        if (quote) quote.insertAdjacentElement('beforebegin', gallery);
        else panel.appendChild(gallery);
      }
    })();
  }
})();
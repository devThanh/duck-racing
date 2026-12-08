/**
 * Original Procedural Rubber Duck Artwork (Canvas + SVG)
 * Renders all 20 playful ducks with unique colors and accessories at crisp vector quality.
 * Authored specifically for Duck Race – Shake to Win (MIT License).
 */

import { getDuckStyle } from './config.js';

function drawHatOnCanvas(ctx, hat, r) {
  ctx.save();
  switch (hat) {
    case 'crown':
      ctx.fillStyle = '#FFD43B';
      ctx.strokeStyle = '#B87400';
      ctx.lineWidth = r * 0.08;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, -r * 0.72);
      ctx.lineTo(-r * 0.38, -r * 1.12);
      ctx.lineTo(-r * 0.14, -r * 0.92);
      ctx.lineTo(0, -r * 1.2);
      ctx.lineTo(r * 0.14, -r * 0.92);
      ctx.lineTo(r * 0.38, -r * 1.12);
      ctx.lineTo(r * 0.34, -r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'cap':
      ctx.fillStyle = '#1971C2';
      ctx.beginPath();
      ctx.arc(0, -r * 0.76, r * 0.42, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#1864AB';
      ctx.fillRect(-r * 0.3, -r * 0.8, r * 0.85, r * 0.14);
      break;
    case 'bow':
      ctx.fillStyle = '#FF3366';
      ctx.beginPath();
      ctx.ellipse(-r * 0.22, -r * 0.92, r * 0.22, r * 0.14, -0.3, 0, Math.PI * 2);
      ctx.ellipse(r * 0.18, -r * 0.92, r * 0.22, r * 0.14, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF';
      ctx.beginPath();
      ctx.arc(-r * 0.02, -r * 0.92, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'shades':
      ctx.fillStyle = '#1A1B1E';
      ctx.fillRect(r * 0.02, -r * 0.56, r * 0.44, r * 0.22);
      ctx.strokeStyle = '#FFF';
      ctx.lineWidth = r * 0.05;
      ctx.beginPath();
      ctx.moveTo(r * 0.08, -r * 0.49);
      ctx.lineTo(r * 0.2, -r * 0.4);
      ctx.stroke();
      break;
    case 'bandana':
      ctx.fillStyle = '#E03131';
      ctx.fillRect(-r * 0.46, -r * 0.82, r * 0.92, r * 0.17);
      ctx.beginPath();
      ctx.moveTo(-r * 0.46, -r * 0.76);
      ctx.lineTo(-r * 0.78, -r * 0.88);
      ctx.lineTo(-r * 0.7, -r * 0.62);
      ctx.closePath();
      ctx.fill();
      break;
    case 'flower':
      ctx.fillStyle = '#FFF0F6';
      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5;
        ctx.beginPath();
        ctx.arc(-r * 0.1 + Math.cos(ang) * r * 0.16, -r * 0.96 + Math.sin(ang) * r * 0.16, r * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#FFD43B';
      ctx.beginPath();
      ctx.arc(-r * 0.1, -r * 0.96, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'snorkel':
      ctx.strokeStyle = '#0B7285';
      ctx.lineWidth = r * 0.12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, -r * 0.3);
      ctx.lineTo(-r * 0.56, -r * 0.3);
      ctx.lineTo(-r * 0.56, -r * 1.15);
      ctx.stroke();
      ctx.fillStyle = '#FF6B6B';
      ctx.beginPath();
      ctx.arc(-r * 0.56, -r * 1.18, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'headphones':
      ctx.strokeStyle = '#2B2D42';
      ctx.lineWidth = r * 0.11;
      ctx.beginPath();
      ctx.arc(-r * 0.04, -r * 0.55, r * 0.48, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.fillStyle = '#EF233C';
      ctx.beginPath();
      ctx.ellipse(-r * 0.36, -r * 0.45, r * 0.13, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'pirate':
      ctx.fillStyle = '#212529';
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, -r * 0.72);
      ctx.quadraticCurveTo(0, -r * 1.25, r * 0.58, -r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFF';
      ctx.beginPath();
      ctx.arc(0, -r * 0.88, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'wizard':
      ctx.fillStyle = '#364FC7';
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 0.72);
      ctx.lineTo(0, -r * 1.48);
      ctx.lineTo(r * 0.52, -r * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFD43B';
      ctx.beginPath();
      ctx.arc(0, -r * 1.02, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'tiara':
      ctx.strokeStyle = '#FFD43B';
      ctx.lineWidth = r * 0.09;
      ctx.beginPath();
      ctx.arc(0, -r * 0.65, r * 0.4, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = '#FF6B9E';
      ctx.beginPath();
      ctx.arc(0, -r * 1.07, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'beanie':
      ctx.fillStyle = '#087F5B';
      ctx.beginPath();
      ctx.arc(0, -r * 0.74, r * 0.42, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#E6FCF5';
      ctx.beginPath();
      ctx.arc(0, -r * 1.2, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'star':
      ctx.fillStyle = '#FFF3BF';
      ctx.strokeStyle = '#E67700';
      ctx.lineWidth = r * 0.06;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a1 = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        const a2 = a1 + Math.PI / 5;
        ctx.lineTo(Math.cos(a1) * r * 0.28, -r * 1.05 + Math.sin(a1) * r * 0.28);
        ctx.lineTo(Math.cos(a2) * r * 0.12, -r * 1.05 + Math.sin(a2) * r * 0.12);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'beret':
      ctx.fillStyle = '#862E9C';
      ctx.beginPath();
      ctx.ellipse(-r * 0.06, -r * 0.9, r * 0.48, r * 0.2, -0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5F3DC4';
      ctx.lineWidth = r * 0.07;
      ctx.beginPath();
      ctx.moveTo(-r * 0.06, -r * 1.08);
      ctx.lineTo(-r * 0.14, -r * 1.2);
      ctx.stroke();
      break;
    case 'chef':
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#ADB5BD';
      ctx.lineWidth = r * 0.06;
      ctx.beginPath();
      ctx.arc(-r * 0.2, -r * 1.06, r * 0.2, 0, Math.PI * 2);
      ctx.arc(0, -r * 1.14, r * 0.24, 0, Math.PI * 2);
      ctx.arc(r * 0.2, -r * 1.06, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-r * 0.32, -r * 0.96, r * 0.64, r * 0.26);
      ctx.strokeRect(-r * 0.32, -r * 0.96, r * 0.64, r * 0.26);
      break;
    case 'cowboy':
      ctx.fillStyle = '#7F4F24';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.78, r * 0.64, r * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-r * 0.34, -r * 1.14, r * 0.68, r * 0.38, r * 0.12);
      ctx.fill();
      ctx.fillStyle = '#FFD43B';
      ctx.fillRect(-r * 0.34, -r * 0.88, r * 0.68, r * 0.08);
      break;
    case 'halo':
      ctx.strokeStyle = '#FFD43B';
      ctx.lineWidth = r * 0.1;
      ctx.beginPath();
      ctx.ellipse(0, -r * 1.12, r * 0.42, r * 0.12, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'party':
      ctx.fillStyle = '#FF6B6B';
      ctx.beginPath();
      ctx.moveTo(-r * 0.3, -r * 0.76);
      ctx.lineTo(0, -r * 1.38);
      ctx.lineTo(r * 0.3, -r * 0.76);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFD43B';
      ctx.beginPath();
      ctx.arc(0, -r * 1.4, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'viking':
      ctx.fillStyle = '#868E96';
      ctx.beginPath();
      ctx.arc(0, -r * 0.74, r * 0.42, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#FFF9DB';
      ctx.beginPath();
      ctx.moveTo(-r * 0.38, -r * 0.82);
      ctx.quadraticCurveTo(-r * 0.7, -r * 1.05, -r * 0.52, -r * 1.24);
      ctx.quadraticCurveTo(-r * 0.46, -r * 0.96, -r * 0.28, -r * 0.92);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(r * 0.38, -r * 0.82);
      ctx.quadraticCurveTo(r * 0.7, -r * 1.05, r * 0.52, -r * 1.24);
      ctx.quadraticCurveTo(r * 0.46, -r * 0.96, r * 0.28, -r * 0.92);
      ctx.fill();
      break;
    default:
      break;
  }
  ctx.restore();
}

/**
 * Draws an animated rubber duck facing right onto an HTML5 Canvas context.
 */
export function drawDuckCanvas(ctx, x, y, radius, duckId, anim = {}) {
  const style = getDuckStyle(duckId);
  const {
    bobOffset = 0,
    tilt = 0,
    wingFlap = 0,
    kickPhase = 0,
    speedRatio = 0,
    isLeader = false,
  } = anim;

  ctx.save();
  ctx.translate(x, y + bobOffset);
  ctx.rotate(tilt);

  // Ground contact shadow
  const runHop = Math.abs(Math.sin(kickPhase)) * radius * (0.08 + speedRatio * 0.14);
  ctx.fillStyle = 'rgba(11, 61, 102, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, radius * 0.88, radius * (0.85 - speedRatio * 0.08), radius * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, -runHop);

  // Two cute running orange legs + webbed feet striding beneath the duck!
  const strideAngle = Math.sin(kickPhase) * (0.35 + speedRatio * 0.55);
  const drawRunningLeg2D = (hipX, angle) => {
    ctx.save();
    ctx.translate(hipX, radius * 0.42);
    ctx.rotate(angle);
    ctx.strokeStyle = style.beak;
    ctx.lineWidth = Math.max(2.2, radius * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, radius * 0.36);
    ctx.stroke();
    ctx.fillStyle = style.beak;
    ctx.beginPath();
    ctx.ellipse(radius * 0.14, radius * 0.4, radius * 0.24, radius * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawRunningLeg2D(-radius * 0.18, -strideAngle);
  drawRunningLeg2D(radius * 0.08, strideAngle);

  // Tail tuft
  ctx.fillStyle = style.body;
  ctx.strokeStyle = 'rgba(16, 42, 67, 0.32)';
  ctx.lineWidth = Math.max(1.2, radius * 0.08);
  ctx.beginPath();
  ctx.moveTo(-radius * 0.75, radius * 0.06);
  ctx.lineTo(-radius * 1.16, -radius * 0.26);
  ctx.lineTo(-radius * 0.86, radius * 0.36);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Plump floating body
  ctx.fillStyle = style.body;
  ctx.beginPath();
  ctx.ellipse(-radius * 0.08, radius * 0.2, radius * 0.86, radius * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Subtle belly highlight
  ctx.fillStyle = style.accent;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.ellipse(-radius * 0.04, radius * 0.08, radius * 0.55, radius * 0.22, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Head
  ctx.fillStyle = style.body;
  ctx.beginPath();
  ctx.arc(radius * 0.44, -radius * 0.34, radius * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Beak (facing right)
  ctx.fillStyle = style.beak;
  ctx.beginPath();
  ctx.ellipse(radius * 0.96, -radius * 0.26, radius * 0.28, radius * 0.14, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cute eye (skipped if shades cover it, still draws tiny gleam)
  ctx.fillStyle = '#102A43';
  ctx.beginPath();
  ctx.arc(radius * 0.62, -radius * 0.44, radius * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(radius * 0.65, -radius * 0.47, radius * 0.04, 0, Math.PI * 2);
  ctx.fill();

  // Rosy cheek
  ctx.fillStyle = 'rgba(255, 107, 129, 0.45)';
  ctx.beginPath();
  ctx.ellipse(radius * 0.5, -radius * 0.26, radius * 0.11, radius * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated flapping wing
  ctx.save();
  ctx.translate(-radius * 0.16, radius * 0.14);
  ctx.rotate(Math.sin(wingFlap) * (0.14 + speedRatio * 0.32));
  ctx.fillStyle = style.wing;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 0.44, radius * 0.25, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Hat / accessory centered on head
  ctx.save();
  ctx.translate(radius * 0.44, -radius * 0.34);
  drawHatOnCanvas(ctx, style.hat, radius * 0.92);
  ctx.restore();

  // Small floating golden star for current leader during race
  if (isLeader) {
    ctx.fillStyle = '#FFD43B';
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = Math.max(1, radius * 0.06);
    const sx = radius * 0.44;
    const sy = -radius * 1.48;
    const sr = radius * 0.22;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a1 = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      const a2 = a1 + Math.PI / 5;
      const px1 = sx + Math.cos(a1) * sr;
      const py1 = sy + Math.sin(a1) * sr;
      const px2 = sx + Math.cos(a2) * (sr * 0.45);
      const py2 = sy + Math.sin(a2) * (sr * 0.45);
      if (i === 0) ctx.moveTo(px1, py1);
      else ctx.lineTo(px1, py1);
      ctx.lineTo(px2, py2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Generates an inline SVG string for UI badges, duck picker cards, and winner celebration.
 */
export function createDuckSvg(duckId, size = 48) {
  const style = getDuckStyle(duckId);
  const hatAccent =
    style.hat === 'crown'
      ? '<polygon points="44,18 42,8 50,14 56,5 62,14 70,8 68,18" fill="#FFD43B" stroke="#B87400" stroke-width="2"/>'
      : style.hat === 'cap'
        ? '<path d="M41,20 A15,12 0 0,1 71,20 Z" fill="#1971C2"/><rect x="48" y="18" width="28" height="5" rx="2" fill="#1864AB"/>'
        : style.hat === 'bow'
          ? '<ellipse cx="49" cy="14" rx="7" ry="4.5" transform="rotate(-16 49 14)" fill="#FF3366"/><ellipse cx="62" cy="14" rx="7" ry="4.5" transform="rotate(16 62 14)" fill="#FF3366"/><circle cx="55.5" cy="14" r="3" fill="#FFF"/>'
          : style.hat === 'shades'
            ? '<rect x="55" y="24" width="16" height="8" rx="2" fill="#1A1B1E"/>'
            : style.hat === 'halo'
              ? '<ellipse cx="56" cy="9" rx="14" ry="4" fill="none" stroke="#FFD43B" stroke-width="3"/>'
              : style.hat === 'wizard'
                ? '<polygon points="41,20 56,2 71,20" fill="#364FC7"/><circle cx="56" cy="13" r="2.8" fill="#FFD43B"/>'
                : style.hat === 'party'
                  ? '<polygon points="46,19 56,3 66,19" fill="#FF6B6B"/><circle cx="56" cy="3" r="3" fill="#FFD43B"/>'
                  : style.hat === 'chef'
                    ? '<circle cx="49" cy="12" r="6" fill="#FFF" stroke="#CED4DA" stroke-width="1.5"/><circle cx="56" cy="9" r="7" fill="#FFF" stroke="#CED4DA" stroke-width="1.5"/><circle cx="63" cy="12" r="6" fill="#FFF" stroke="#CED4DA" stroke-width="1.5"/><rect x="46" y="13" width="20" height="8" fill="#FFF" stroke="#CED4DA" stroke-width="1.5"/>'
                    : style.hat === 'bandana'
                      ? '<rect x="41" y="18" width="30" height="5.5" rx="2" fill="#E03131"/>'
                      : style.hat === 'pirate'
                        ? '<path d="M38,20 Q56,3 74,20 Z" fill="#212529"/><circle cx="56" cy="15" r="3" fill="#FFF"/>'
                        : style.hat === 'star'
                          ? '<circle cx="56" cy="10" r="5" fill="#FFF3BF" stroke="#E67700" stroke-width="2"/>'
                          : style.hat === 'headphones'
                            ? '<path d="M41,28 A15,15 0 0,1 71,28" fill="none" stroke="#2B2D42" stroke-width="3.5"/><ellipse cx="43" cy="31" rx="4" ry="6" fill="#EF233C"/>'
                            : style.hat === 'cowboy'
                              ? '<ellipse cx="56" cy="18" rx="20" ry="4" fill="#7F4F24"/><rect x="45" y="7" width="22" height="12" rx="4" fill="#7F4F24"/>'
                              : style.hat === 'flower'
                                ? '<circle cx="53" cy="13" r="4" fill="#FFF0F6"/><circle cx="59" cy="13" r="4" fill="#FFF0F6"/><circle cx="56" cy="10" r="4" fill="#FFF0F6"/><circle cx="56" cy="13" r="3" fill="#FFD43B"/>'
                                : style.hat === 'beanie'
                                  ? '<path d="M42,20 A14,12 0 0,1 70,20 Z" fill="#087F5B"/><circle cx="56" cy="7" r="4" fill="#E6FCF5"/>'
                                  : style.hat === 'beret'
                                    ? '<ellipse cx="54" cy="14" rx="15" ry="6" transform="rotate(-10 54 14)" fill="#862E9C"/>'
                                    : style.hat === 'tiara'
                                      ? '<path d="M44,19 Q56,8 68,19" fill="none" stroke="#FFD43B" stroke-width="3"/><circle cx="56" cy="12" r="3" fill="#FF6B9E"/>'
                                      : style.hat === 'snorkel'
                                        ? '<path d="M44,34 L36,34 L36,9" fill="none" stroke="#0B7285" stroke-width="3.5" stroke-linecap="round"/><circle cx="36" cy="8" r="3" fill="#FF6B6B"/>'
                                        : style.hat === 'viking'
                                          ? '<path d="M42,20 A14,12 0 0,1 70,20 Z" fill="#868E96"/><path d="M42,17 Q33,10 38,5" fill="none" stroke="#FFF9DB" stroke-width="3.5" stroke-linecap="round"/><path d="M70,17 Q79,10 74,5" fill="none" stroke="#FFF9DB" stroke-width="3.5" stroke-linecap="round"/>'
                                          : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 80" width="${size}" height="${Math.round(size * 0.83)}" aria-hidden="true">
    <ellipse cx="44" cy="67" rx="28" ry="6" fill="rgba(16,42,67,0.12)"/>
    <polygon points="20,46 8,36 17,56" fill="${style.body}" stroke="rgba(16,42,67,0.28)" stroke-width="2.2" stroke-linejoin="round"/>
    <ellipse cx="42" cy="52" rx="26" ry="16" fill="${style.body}" stroke="rgba(16,42,67,0.28)" stroke-width="2.2"/>
    <ellipse cx="44" cy="48" rx="16" ry="7" fill="${style.accent}" opacity="0.55"/>
    <circle cx="56" cy="31" r="15" fill="${style.body}" stroke="rgba(16,42,67,0.28)" stroke-width="2.2"/>
    <ellipse cx="74" cy="34" rx="9" ry="4.8" fill="${style.beak}" stroke="rgba(16,42,67,0.28)" stroke-width="2"/>
    <circle cx="62" cy="27" r="3.2" fill="#102A43"/>
    <circle cx="63" cy="26" r="1.2" fill="#FFFFFF"/>
    <ellipse cx="58" cy="34" rx="3.4" ry="2.2" fill="rgba(255,107,129,0.45)"/>
    <ellipse cx="39" cy="51" rx="13" ry="7.5" transform="rotate(-10 39 51)" fill="${style.wing}" stroke="rgba(16,42,67,0.25)" stroke-width="2"/>
    ${hatAccent}
  </svg>`;
}

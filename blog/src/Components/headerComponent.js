import { getImagePath } from '../utils/general.js';
import { MusicPlayer } from './spotifyComponent.js';

const images = [
  "a.png",
  "b.png",
  "c.png",
  "d.png",
  "e.png",
  "f.png",
];

// t.png (the Tehran plate) is the one piece that stays fully visible and
// heartbeats - the rest sit static at a low, constant opacity.
const HEARTBEAT_IMAGE = "t.png";

const HeaderImages = () => (
  <div className="header-container-wrapper">
    {images.map((src, index) => (
      <img
        key={index}
        className="headerImage header-image-item"
        src={getImagePath(src, 'header')}
        alt=""
      />
    ))}
    <img
      className="headerImage header-image-item active"
      src={getImagePath(HEARTBEAT_IMAGE, 'header')}
      alt="Header Tehran"
    />
  </div>
);

// The picture wall and the "listening to" bar, under the top bar.
export default function HeaderComponent() {
  return (
    <section className="hero">
      <HeaderImages />
      <MusicPlayer />
    </section>
  );
}

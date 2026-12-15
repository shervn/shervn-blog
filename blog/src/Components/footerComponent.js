import { Icon } from 'semantic-ui-react';
import { getImagePath } from '../utils/general.js';

const LINKS = [
  { href: 'https://soundcloud.com/shervn', icon: 'soundcloud', label: 'SoundCloud' },
  { href: 'https://github.com/shervn/', icon: 'github', label: 'GitHub' },
  { href: 'mailto:shervin.dehghani@gmail.com', icon: 'mail', label: 'Email' },
];

const Footer = () => (
  <footer id="footer">
    <img className="headerImage" id="setarPicture" src={getImagePath('setar.png', 'header')} alt="Setar" />
    <ul id="footerIcons">
      {LINKS.map(({ href, icon, label }) => (
        <li key={icon}>
          <a className="icon-btn" href={href} aria-label={label}><Icon name={icon} /></a>
        </li>
      ))}
    </ul>
    <p className="foot-copy">© shervn {new Date().getFullYear()}</p>
  </footer>
);

export default Footer;

import './ui/styles.css';
import { mountRepaginateApp } from './ui/app';

const root = document.getElementById('app');
if (root) {
  void mountRepaginateApp(root);
}

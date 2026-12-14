import '../css/index.css';

import 'antd/es/button/style/css';
import 'antd/es/grid/style/css';
import 'antd/es/layout/style/css';
import 'antd/es/space/style/css';
import 'antd/es/typography/style/css';
import 'antd/es/image/style/css';

import React from 'react';
import ReactDOM from 'react-dom';
import TourApp from '../components/TourApp';

const containerElement = document.getElementById('container');
ReactDOM.render(<TourApp />, containerElement);

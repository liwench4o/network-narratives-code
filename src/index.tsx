import './css/index.css';

// Keep shared Ant Design v4 styles in the same order as the Tours entry, before app overrides.
import 'antd/es/button/style/css';
import 'antd/es/grid/style/css';
import 'antd/es/layout/style/css';
import 'antd/es/space/style/css';
import 'antd/es/typography/style/css';

import 'antd/es/card/style/css';
import 'antd/es/checkbox/style/css';
import 'antd/es/divider/style/css';
import 'antd/es/drawer/style/css';
import 'antd/es/input/style/css';
import 'antd/es/message/style/css';
import 'antd/es/modal/style/css';
import 'antd/es/notification/style/css';
import 'antd/es/popconfirm/style/css';
import 'antd/es/popover/style/css';
import 'antd/es/progress/style/css';
import 'antd/es/radio/style/css';
import 'antd/es/select/style/css';
import 'antd/es/switch/style/css';
import 'antd/es/tabs/style/css';
import 'antd/es/tooltip/style/css';
import 'antd/es/tree/style/css';
import 'antd/es/upload/style/css';

import React from 'react';
import ReactDOM from 'react-dom';
import App from './components/App';

const containerElement = document.getElementById('container');
ReactDOM.render(<App />, containerElement);

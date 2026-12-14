const path = require('path');
const { merge } = require('webpack-merge');
process.env.NODE_ENV = 'development';
const common = require('./webpack.common.js');

module.exports = merge(common, {
    mode: 'development',
    devtool: 'inline-source-map',
    devServer: {
        open: process.env.OPEN_BROWSER !== 'false',
        host: '127.0.0.1',
        static: [
            {
                directory: path.join(__dirname, 'dist'),
            },
        ],
        client: {
            logging: 'info',
            overlay: {
                errors: false,
                warnings: false,
            },
        },
        compress: true,
        hot: true,
        port: 8090,
    },
});

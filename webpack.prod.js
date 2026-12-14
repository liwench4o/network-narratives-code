const { merge } = require('webpack-merge');
process.env.NODE_ENV = 'production';
const common = require('./webpack.common.js');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const CssMinimizerPlugin = require('css-minimizer-webpack-plugin');

module.exports = merge(common, {
    mode: 'production',
    // Webpack measures emitted bytes. The release gate also checks gzip per HTML entry.
    performance: {
        hints: 'warning',
        assetFilter: (name, _source, info) => !info.copied && /\.(js|css)$/.test(name),
        maxEntrypointSize: 1792 * 1024, // 1.75 MiB for the initial JS and CSS together
        maxAssetSize: 3 * 1024 * 1024, // Includes the 2.70 MiB on-demand Monaco bundle and workers
    },
    plugins: [
        new MiniCssExtractPlugin({
            filename: 'css/[name].[contenthash:12].css',
            chunkFilename: 'css/[name].[contenthash:12].css',
        }),
    ],
    optimization: {
        minimizer: ['...', new CssMinimizerPlugin()],
    },
});

const webpack = require('webpack');
const path = require('path');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const ESLintWebpackPlugin = require('eslint-webpack-plugin');
const ForkTsCheckerWebpackPlugin = require('fork-ts-checker-webpack-plugin');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const MonacoWebpackPlugin = require('monaco-editor-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const typescriptPath = require.resolve('typescript');
const { deploymentPaths, mapboxConfig } = require('./config/deployment.cjs');

const { assetPath: ASSET_PATH, appBasePath: APP_BASE_PATH } = deploymentPaths();
const mapbox = mapboxConfig();
const copyIgnore = ['**/.DS_Store', '**/._*', '**/.env', '**/.env.*'];
const isProduction = process.env.NODE_ENV === 'production';

module.exports = {
    context: __dirname, // to automatically find tsconfig.json
    entry: {
        index: './src/index.tsx',
        tours: './src/tours/index.tsx',
    },
    resolve: {
        extensions: ['.tsx', '.ts', '.js'],
        // Match Vitest. The 0.0.4 package entry uses the wrong case on Linux.
        alias: { netclustering$: require.resolve('netclustering/dist/netclustering.esm.js') },
    },
    output: {
        path: path.resolve(__dirname, process.env.BUILD_DIR || 'dist'),
        filename: isProduction ? 'js/[name].[contenthash:12].js' : 'js/[name].bundle.js',
        chunkFilename: isProduction ? 'js/[name].[contenthash:12].js' : 'js/[name].bundle.js',
        clean: true,
        publicPath: ASSET_PATH,
    },
    optimization: {
        usedExports: true,
        moduleIds: 'deterministic',
        runtimeChunk: 'single',
        splitChunks: {
            cacheGroups: {
                vendor: {
                    test: /[\\/]node_modules[\\/]/,
                    chunks: 'all',
                },
            },
        },
    },
    module: {
        rules: [
            // fmin 0.0.4 declares ESM but ships the UMD bundle used by G2Plot.
            { test: /[\\/]fmin[\\/]build[\\/]fmin\.js$/, type: 'javascript/auto' },
            {
                test: /\.(js|jsx)$/,
                use: 'babel-loader',
                exclude: /node_modules/,
            },
            {
                test: /\.ts(x)?$/,
                use: [
                    {
                        loader: 'ts-loader',
                        options: {
                            compiler: typescriptPath,
                            transpileOnly: true,
                        },
                    },
                ],
            },
            {
                test: /\.css$/i,
                use: [
                    isProduction ? MiniCssExtractPlugin.loader : 'style-loader',
                    {
                        loader: 'css-loader',
                        options: {
                            importLoaders: 1,
                        },
                    },
                    'postcss-loader',
                ],
            },
            {
                test: /\.(png|jpg|jpeg|gif)$/i,
                type: 'asset/resource',
                generator: {
                    filename: 'images/[hash][ext][query]',
                },
            },
            {
                test: /\.(woff|woff2|eot|ttf|otf)$/i,
                type: 'asset/resource',
            },
            {
                test: /\.svg/,
                type: 'asset/inline',
            },
        ],
    },
    plugins: [
        new webpack.ProgressPlugin(),
        new HtmlWebpackPlugin({
            title: 'NetworkNarratives',
            filename: 'index.html',
            template: path.resolve(__dirname, 'template.html'),
            chunks: ['index'],
            inject: true,
            hash: false,
            cache: true,
            minify: {
                collapseWhitespace: false,
                removeComments: true,
                removeRedundantAttributes: true,
                removeScriptTypeAttributes: true,
                removeStyleLinkTypeAttributes: true,
                useShortDoctype: true,
            },
        }),
        new HtmlWebpackPlugin({
            title: 'NetworkNarratives Tours',
            filename: 'tours/index.html',
            template: path.resolve(__dirname, 'template.html'),
            chunks: ['tours'],
            inject: true,
            hash: false,
            cache: true,
            minify: {
                collapseWhitespace: false,
                removeComments: true,
                removeRedundantAttributes: true,
                removeScriptTypeAttributes: true,
                removeStyleLinkTypeAttributes: true,
                useShortDoctype: true,
            },
        }),
        new ForkTsCheckerWebpackPlugin({
            typescript: {
                typescriptPath,
            },
        }),
        new ESLintWebpackPlugin({
            context: path.resolve(__dirname, 'src'),
            extensions: ['js', 'jsx', 'ts', 'tsx'],
            failOnWarning: false,
        }),
        new webpack.DefinePlugin({
            'process.env.ASSET_PATH': JSON.stringify(ASSET_PATH),
            'process.env.APP_BASE_PATH': JSON.stringify(APP_BASE_PATH),
            'process.env.MAPBOX_TOKEN': JSON.stringify(mapbox.token),
            'process.env.MAPBOX_STYLE': JSON.stringify(mapbox.style),
        }),
        new webpack.ProvidePlugin({
            process: 'process/browser',
        }),
        new CopyWebpackPlugin({
            patterns: [
                {
                    from: path.join(__dirname, './assets'),
                    to: 'assets',
                    globOptions: { ignore: copyIgnore },
                },
                {
                    from: path.join(__dirname, './public/vistorian2'),
                    to: 'vistorian2',
                    globOptions: { ignore: copyIgnore },
                },
            ],
        }),
        new MonacoWebpackPlugin({
            languages: ['json'],
        }),
        new webpack.ContextReplacementPlugin(/moment[\/\\]locale$/, /en/),
    ],
};

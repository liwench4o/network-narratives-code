declare module 'vistorian-core/lib/vistorian-core.js' {
    const core: {
        dynamicgraph: {
            DynamicGraph: new (...args: any[]) => any;
        };
    };

    export = core;
}

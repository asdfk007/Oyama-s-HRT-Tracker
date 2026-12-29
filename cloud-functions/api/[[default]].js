import handleApi from '../../scripts/edgeone/bundle.mjs';

export async function onRequest(context) {
    return handleApi(context);
}

import { buildFilter, convolution, normalization, relu, maxPoolingCoolered, flattenColor } from "../main.js";
import { loadImage } from "../loadImage.js";
import type { window } from "../main.js";

export const imageSize = 150;
export const windowSize: window = { size: 2, step: 2 };

const scaleChannels = (data: number[][][]) => {

    const channels = data?.[0]?.[0]?.length;
    const maxValues: number[] = new Array(channels).fill(0);

    for (let i = 0; i < data.length; i++) {
        for (let j = 0; j < data[i].length; j++) {
            for (let c = 0; c < channels; c++) {
                if (data[i][j][c] > maxValues[c]) {
                    maxValues[c] = data[i][j][c];
                }
            }
        }
    }

    const result: number[][][] = [];

    for (let i = 0; i < data.length; i++) {

        const row: number[][] = [];

        for (let j = 0; j < data[i].length; j++) {

            const pixel: number[] = [];

            for (let c = 0; c < channels; c++) {
                pixel.push(maxValues[c] === 0 ? 0 : data[i][j][c] / maxValues[c]);
            }

            row.push(pixel);

        }

        result.push(row);

    }

    return result;

}// /scaleChannels

const applyFilters = (image: number[][][], filterList: number[][], depth: number) => {

    const maps: number[][][] = [];

    for (let f = 0; f < filterList.length; f++) {
        const filter = buildFilter(filterList[f], depth);
        maps.push(convolution(image, filter));
    }

    const stacked: number[][][] = [];

    for (let i = 0; i < maps[0].length; i++) {

        const row: number[][] = [];

        for (let j = 0; j < maps[0][0].length; j++) {

            const pixel: number[] = [];

            for (let f = 0; f < maps.length; f++) {
                pixel.push(maps[f][i][j]);
            }

            row.push(pixel);

        }

        stacked.push(row);

    }

    return stacked;

}// /applyFilters

export const featuresFromImage = async (path: string, one: number[][], two: number[][]) => {

    const normalized = normalization(await loadImage(path, imageSize));

    const pooledOne = maxPoolingCoolered(relu(applyFilters(normalized, one, 3)), windowSize.size, windowSize.step);
    const pooledTwo = maxPoolingCoolered(relu(applyFilters(pooledOne, two, one.length)), windowSize.size, windowSize.step);

    return flattenColor(scaleChannels(pooledTwo));

}// /featuresFromImage
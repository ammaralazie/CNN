
import fs from 'fs';

const groupOne: unknown[] = [];
const groupTwo: unknown[] = [];

type TrainedFilters = {
    one: typeof groupOne;
    two: typeof groupTwo;
};

export default (): TrainedFilters => {
    if (!fs.existsSync('./utils/trained-filters.json')) {
        return {
            one: structuredClone(groupOne),
            two: structuredClone(groupTwo)
        };
    }

    return JSON.parse(
        fs.readFileSync('./utils/trained-filters.json', 'utf-8')
    );
};
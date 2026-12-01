import ManagerService from '../../services/v1/ManagerService.js';

export const getAllExperimentsByQuery = async (req, res, next) => {
  // ?orderBy=lastUpdated,desc&lastActivityId=65a1f...&lastValue=2023-12-23T14:05:32.123Z
  try {
    const { orderBy, lastActivityId, lastValue, text, ownedOnly, published, standard, transcription  } = req.query;
    const experiments = await ManagerService.findAccessibleExperiments(
      req.headers.authorization, lastActivityId, text, ownedOnly, published, standard, transcription, orderBy, lastValue
    );
    res.status(200).json(experiments);
  } catch (error) {
    next(error);
  }
};

export const getExperimentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const experiment = await ManagerService.findExperimentById(id, req.headers.authorization);
    res.status(200).json(experiment);
  } catch (error) {
    next(error);
  }
};

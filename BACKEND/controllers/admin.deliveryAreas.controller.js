import * as deliveryAreasService from '../services/admin.deliveryAreas.service.js';

function handleServiceError(error, res, next) {
  if (error.status) return res.status(error.status).json({ error: error.message, code: error.code });
  next(error);
}

export const listDeliveryAreas = async (req, res, next) => {
  try {
    res.status(200).json(await deliveryAreasService.listDeliveryAreas());
  } catch (error) {
    next(error);
  }
};

export const getDeliveryArea = async (req, res, next) => {
  try {
    res.status(200).json(await deliveryAreasService.getDeliveryArea(req.params.id));
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const createDeliveryArea = async (req, res, next) => {
  try {
    const area = await deliveryAreasService.createDeliveryArea(req.body);
    res.status(201).json(area);
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const updateDeliveryArea = async (req, res, next) => {
  try {
    const area = await deliveryAreasService.updateDeliveryArea(req.params.id, req.body);
    res.status(200).json(area);
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const toggleDeliveryArea = async (req, res, next) => {
  try {
    res.status(200).json(await deliveryAreasService.toggleDeliveryArea(req.params.id));
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const deleteDeliveryArea = async (req, res, next) => {
  try {
    const force = req.query.force === 'true';
    await deliveryAreasService.deleteDeliveryArea(req.params.id, { force });
    res.status(204).end();
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const listEligibleLocations = async (req, res, next) => {
  try {
    res.status(200).json(await deliveryAreasService.listEligibleLocations(req.params.id));
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const listAssignedLocations = async (req, res, next) => {
  try {
    res.status(200).json(await deliveryAreasService.listAssignedLocations(req.params.id));
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const assignLocations = async (req, res, next) => {
  try {
    const { location_ids, ...defaults } = req.body;
    const result = await deliveryAreasService.assignLocations(req.params.id, location_ids, defaults);
    res.status(201).json(result);
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const updateAssignment = async (req, res, next) => {
  try {
    const result = await deliveryAreasService.updateAssignment(req.params.id, req.params.locationId, req.body);
    res.status(200).json(result);
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const removeAssignment = async (req, res, next) => {
  try {
    await deliveryAreasService.removeAssignment(req.params.id, req.params.locationId);
    res.status(204).end();
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const bulkRemoveAssignments = async (req, res, next) => {
  try {
    await deliveryAreasService.bulkRemoveAssignments(req.params.id, req.body.location_ids);
    res.status(204).end();
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const listLocationDeliveryAreas = async (req, res, next) => {
  try {
    res.status(200).json(await deliveryAreasService.listLocationDeliveryAreas(req.params.id));
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

export const reorderLocationPriority = async (req, res, next) => {
  try {
    const result = await deliveryAreasService.reorderLocationPriority(req.params.id, req.body.ordered_area_ids);
    res.status(200).json(result);
  } catch (error) {
    handleServiceError(error, res, next);
  }
};

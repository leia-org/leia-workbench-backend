import mongoose from 'mongoose';
import { replicationOwnershipQuery } from '../../utils/replicationOwnership.js';
import Replication from '../../models/Replication.js';
import { regexQuery } from '../../utils/search.js';
class ReplicationRepository {
  // READ METHODS

  async findAll({ lastReplicationId, text, orderBy, lastValue, active, repeatable, timed }) {
    return this.findPage({}, { lastReplicationId, text, orderBy, lastValue, active, repeatable, timed });
  }

  async findAllByUser(userId, options) {
    return this.findPage(replicationOwnershipQuery(userId), options);
  }

  async findPage(baseQuery, { lastReplicationId, text, orderBy, lastValue, active, repeatable, timed }) {
    const sortFields = {
      name: { path: 'name', parse: (value) => value },
      updated: { path: 'updatedAt', parse: (value) => new Date(value) },
      created: { path: 'createdAt', parse: (value) => new Date(value) },
      code: { path: 'code', parse: (value) => value },
      status: { path: 'isActive', parse: (value) => value === 'true' || value === true },
    };
    const [sortBy, direction = 'desc'] = (orderBy || 'updated,desc').split(',');
    const field = sortFields[sortBy];
    if (!field || !['asc', 'desc'].includes(direction)) {
      throw Object.assign(new Error('Invalid replication sort'), { statusCode: 400 });
    }

    const conditions = [baseQuery];
    if (text?.trim()) {
      const nameRegex = regexQuery(text, 'name').name;
      const codeRegex = regexQuery(text, 'code').code;
      const ownerRegex = regexQuery(text, 'experiment.user.email')['experiment.user.email'];
      conditions.push({ $or: [{ name: nameRegex }, { code: codeRegex }, { 'experiment.user.email': ownerRegex }] });
    }
    if (active !== undefined) conditions.push({ isActive: active });
    if (repeatable !== undefined) conditions.push({ isRepeatable: repeatable });
    if (timed === true) conditions.push({ duration: { $gt: 0 } });
    if (timed === false) conditions.push({ $or: [{ duration: null }, { duration: { $lte: 0 } }] });

    const dir = direction === 'desc' ? -1 : 1;
    const operator = dir === -1 ? '$lt' : '$gt';
    const sort = { [field.path]: dir, _id: dir };
    if (lastReplicationId) {
      const lastId = new mongoose.Types.ObjectId(lastReplicationId);
      const last = field.parse(lastValue);
      if (last instanceof Date && Number.isNaN(last.getTime())) {
        throw Object.assign(new Error('Invalid replication cursor value'), { statusCode: 400 });
      }
      conditions.push({
        $or: [
          { [field.path]: { [operator]: last } },
          { [field.path]: last, _id: { [operator]: lastId } },
        ],
      });
    }

    const limit = 10;
    const results = await Replication.find({ $and: conditions }).sort(sort).limit(limit + 1);
    const replications = results.slice(0, limit);
    const hasMore = results.length > limit;
    const lastReplication = replications.at(-1);
    return {
      replications,
      nextCursor: hasMore ? lastReplication.id : null,
      nextValue: hasMore ? lastReplication[field.path] : null,
    };
  }
  async findById(id) {
    return await Replication.findById(id);
  }

  async findByCode(code) {
    return await Replication.findOne({ code });
  }

  async findLeia(id, leiaId) {
    const replication = await Replication.findById(id);
    if (replication) {
      leiaId = new mongoose.Types.ObjectId(String(leiaId));
      return replication.experiment.leias.find((l) => leiaId.equals(l.id));
    } else {
      return null;
    }
  }

  async checkSharedAccess(id, token) {
    return !!(await Replication.exists({ _id: id, isShared: true, shareToken: token }));
  }

  async existsByName(name) {
    return await Replication.exists({ name });
  }
  // WRITE METHODS

  async create(replicationData) {
    const replication = new Replication(replicationData);
    return await replication.save();
  }

  async update(id, replicationData) {
    return await Replication.findByIdAndUpdate(id, replicationData, { new: true });
  }

  async regenerateCode(id) {
    const replication = await Replication.findById(id);
    if (!replication) {
      throw new Error('Replication not found');
    }
    await replication.regenerateCode();
    return await replication.save();
  }

  async regenerateShareToken(id) {
    const replication = await Replication.findById(id);
    if (!replication) {
      throw new Error('Replication not found');
    }
    replication.regenerateShareToken();
    return await replication.save();
  }

  async toggleIsActive(id) {
    return await Replication.findByIdAndUpdate(id, [{ $set: { isActive: { $not: '$isActive' } } }], { new: true });
  }

  async toggleIsShared(id) {
    const replication = await Replication.findById(id);
    if (!replication) {
      throw new Error('Replication not found');
    }

    if (!replication.isShared && !replication.shareToken) {
      replication.regenerateShareToken();
    }

    replication.isShared = !replication.isShared;
    return await replication.save();
  }

  async toggleIsRepeatable(id) {
    return await Replication.findByIdAndUpdate(id, [{ $set: { isRepeatable: { $not: '$isRepeatable' } } }], {
      new: true,
    });
  }

  async updateAskSolution(id, leiaId, askSolution, { clearShowSolution = true } = {}) {
    const update = { 'experiment.leias.$.configuration.askSolution': askSolution };
    if (!askSolution && clearShowSolution) {
      update['experiment.leias.$.configuration.showSolution'] = false;
    }
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $set: update },
      { new: true }
    );
  }

  async updateEvaluationConfiguration(id, leiaId, fields) {
    const update = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) {
        update[`experiment.leias.$.configuration.${key}`] = value;
      }
    }
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $set: update },
      { new: true }
    );
  }

  async updateEvaluateSolution(id, leiaId, evaluateSolution) {
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $set: { 'experiment.leias.$.configuration.evaluateSolution': evaluateSolution } },
      { new: true }
    );
  }

  async updateAskSolutionAndEvaluateSolution(id, leiaId, askSolution, evaluateSolution) {
    const update = {
      'experiment.leias.$.configuration.askSolution': askSolution,
      'experiment.leias.$.configuration.evaluateSolution': evaluateSolution,
    };
    if (!evaluateSolution) {
      update['experiment.leias.$.configuration.evaluationMode'] = 'none';
    }
    if (!askSolution) {
      update['experiment.leias.$.configuration.showSolution'] = false;
    }
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $set: update },
      { new: true }
    );
  }

  async updateShowSolution(id, leiaId, showSolution) {
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $set: { 'experiment.leias.$.configuration.showSolution': showSolution } },
      { new: true }
    );
  }

  async updateAskSolutionAndShowSolution(id, leiaId, askSolution, showSolution) {
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      {
        $set: {
          'experiment.leias.$.configuration.askSolution': askSolution,
          'experiment.leias.$.configuration.showSolution': showSolution,
        },
      },
      { new: true }
    );
  }

  async updateLeiaRunnerConfiguration(id, leiaId, runnerConfiguration) {
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $set: { 'experiment.leias.$.runnerConfiguration': runnerConfiguration } },
      { new: true }
    );
  }

  async updateStagePreviousConversation(id, stageId, previousConversation) {
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.stages.id': stageId },
      { $set: { 'experiment.stages.$.previousConversation': previousConversation } },
      { new: true }
    );
  }

  async updateLeiaPreviousStageView(id, leiaId, fields) {
    const update = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) {
        update[`experiment.leias.$.configuration.${key}`] = value;
      }
    }
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $set: update },
      { new: true }
    );
  }

  async updateStageLeiasPreviousStageView(id, stageId, fields) {
    const update = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) {
        update[`experiment.leias.$[leia].configuration.${key}`] = value;
      }
    }
    return await Replication.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true, arrayFilters: [{ 'leia.stageId': stageId }] }
    );
  }

  async incrementLeiaSessionCount(id, leiaId) {
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $inc: { 'experiment.leias.$.sessionCount': 1 } },
      { new: true }
    );
  }

  async decrementLeiaSessionCount(id, leiaId) {
    return await Replication.findOneAndUpdate(
      { _id: id, 'experiment.leias.id': leiaId },
      { $inc: { 'experiment.leias.$.sessionCount': -1 } },
      { new: true }
    );
  }
}

export default new ReplicationRepository();

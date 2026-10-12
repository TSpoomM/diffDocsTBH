import { employeeRepository } from "@/core/repositories/employee.repository";

export class EmployeeService {
  listOptions() {
    return employeeRepository.findOptions();
  }
}

export const employeeService = new EmployeeService();

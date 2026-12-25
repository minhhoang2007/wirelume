// A common mistake: inside always @(*), y is not assigned when sel is 0,
// so the hardware has to REMEMBER the old y. That memory is a latch.
// Run it and read the console, then add `else y = 1'b0;` and run again.
module latch_mistake (
    input      sel,
    input      a,
    output reg y
);
    always @(*) begin
        if (sel) y = a;
    end
endmodule

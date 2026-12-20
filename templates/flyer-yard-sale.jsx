<Frame name="Yard sale" w={816} h={1056} flex="col" p={48} gap={24} bg="#F7F9F4">
  <Frame name="Banner" w="fill" h="hug" flex="col" p={36} gap={8} rounded={20} bg="#14452F" items="center">
    <Text name="Kicker?" w="fill" size={22} font="Poppins" weight={600} textAlign="center" color="#FACC15">Three families · Everything priced to go</Text>
    <Text name="Headline" w="fill" size={116} font="Bebas Neue" weight={400} lineHeight="92%" textAlign="center" color="#FFFFFF">HUGE YARD SALE</Text>
  </Frame>
  <Frame name="Date strip" w="fill" h="hug" flex="row" justify="between" items="center" py={16} px={28} rounded={14} bg="#FACC15">
    <Text name="Dates" size={24} font="Poppins" weight={700} color="#14452F">Sat &amp; Sun · June 6–7</Text>
    <Text name="Hours?" size={22} font="Poppins" weight={600} color="#14452F">8 am – 2 pm · Rain or shine</Text>
  </Frame>
  <Frame name="Showcase ⇄" w="fill" h="fill" flex="row" gap={24}>
    <Frame name="Items?" w="fill" h="fill" flex="col" p={28} gap={14} rounded={20} bg="#E5EFE8" justify="center">
      <Text name="Items heading" w="fill" size={38} font="Bebas Neue" weight={400} color="#14452F">WHAT YOU WILL FIND</Text>
      <Text name="Items list" w="fill" size={21} font="Poppins" weight={500} lineHeight="150%" color="#14261C">Mid-century chairs, kids' bikes, cast-iron cookware, vinyl records, tools &amp; paperback books.</Text>
      <Text name="Price note?" w="fill" size={20} font="Poppins" weight={700} color="#991B1B">Most items $1 to $25</Text>
    </Frame>
    <Rectangle name="Picture?" w="fill" h="fill" rounded={20} fills={[linearGradient([['#BBF7D0', 0], ['#FDE047', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
  </Frame>
  <Frame name="Location" w="fill" h="hug" flex="row" justify="between" items="center" py={20} px={28} rounded={16} bg="#14452F">
    <Text name="Address" size={24} font="Poppins" weight={700} color="#FFFFFF">718 Birchwood Lane</Text>
    <Text name="Direction?" size={20} font="Poppins" weight={500} color="#E5EFE8">Off Route 9 · Cash &amp; Venmo</Text>
  </Frame>
</Frame>
